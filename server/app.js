// Express のアプリを作る（FR1、FR1.1、FR3.1、FR4、NFR1、NFR4）
// テストから鍵、保存先、設定の場所を渡せるように、関数として作る。
import express from 'express';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createStore } from './store.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const FACE_API_DIR = path.join(ROOT, 'node_modules', '@vladmandic', 'face-api');

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const JPEG_DATA_URL_PREFIX = 'data:image/jpeg;base64,';

// 鍵が違うときなどに返す 404。鍵が正しいかどうかは区別できないようにする。
class NotFound extends Error {}
class BadRequest extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

function keyMatches(expected, given) {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(given, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    throw new Error(`設定ファイルを読めませんでした (${file}): ${err.message}`, { cause: err });
  }
}

async function loadTeams(configDir) {
  const teams = await readJson(path.join(configDir, 'teams.json'));
  if (!Array.isArray(teams) || !teams.every((t) => Number.isInteger(t.id) && typeof t.name === 'string')) {
    throw new Error('config/teams.json の形が正しくありません（[{ id, name }] の配列にしてください）');
  }
  return teams;
}

async function loadGlow(configDir) {
  const glow = await readJson(path.join(configDir, 'glow.json'));
  if (!glow || !Array.isArray(glow.tiers)) {
    throw new Error('config/glow.json の形が正しくありません（{ "tiers": [...] } にしてください）');
  }
  return glow.tiers;
}

function parseIntStrict(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return NaN;
}

function decodeJpegDataUrl(image) {
  if (typeof image !== 'string' || !image.startsWith(JPEG_DATA_URL_PREFIX)) {
    throw new BadRequest('画像は JPEG の data URL で送ってください');
  }
  const base64 = image.slice(JPEG_DATA_URL_PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new BadRequest('画像のデータが正しくありません');
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new BadRequest('画像が大きすぎます（5MB まで）');
  }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new BadRequest('画像が JPEG ではありません');
  }
  return bytes;
}

function baseUrl(req) {
  return `${req.protocol}://${req.get('host')}`;
}

// async の route のエラーを error ハンドラーへ渡す
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export async function createApp({ eventKey, dataDir, configDir = path.join(ROOT, 'config') }) {
  if (typeof eventKey !== 'string' || eventKey.length < 16) {
    throw new Error('EVENT_KEY は16文字以上にしてください');
  }
  const store = await createStore({ dataDir });
  const app = express();
  app.disable('x-powered-by');
  // ホスティング先の前段（HTTPS）の後ろで動いても、正しい URL を QR にするため
  app.set('trust proxy', true);

  // 家族の写真やデータを含まない、画面の部品だけを鍵なしで配る
  app.use('/static/js', express.static(path.join(PUBLIC_DIR, 'js')));
  app.use('/static/css', express.static(path.join(PUBLIC_DIR, 'css')));
  app.use('/vendor/face-api/dist', express.static(path.join(FACE_API_DIR, 'dist')));
  app.use('/vendor/face-api/model', express.static(path.join(FACE_API_DIR, 'model')));

  // 鍵の確認（ページと API の両方）
  function requireKey(req, _res, next) {
    if (!keyMatches(eventKey, req.params.key)) return next(new NotFound());
    next();
  }

  const sendPage = (name) => (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(PUBLIC_DIR, name), (err) => {
      if (err) next(err);
    });
  };

  // ---- ページ ----
  app.get('/e/:key/team/:team', requireKey, wrap(async (req, res, next) => {
    const team = parseIntStrict(req.params.team);
    const teams = await loadTeams(configDir);
    if (!teams.some((t) => t.id === team)) throw new NotFound();
    sendPage('team.html')(req, res, next);
  }));
  app.get('/e/:key/board', requireKey, sendPage('board.html'));
  app.get('/e/:key/qr', requireKey, sendPage('qr.html'));

  // ---- API ----
  const api = express.Router({ mergeParams: true });
  api.use(requireKey);
  api.use(express.json({ limit: '8mb' }));

  api.get('/config', wrap(async (_req, res) => {
    const [teams, tiers] = await Promise.all([loadTeams(configDir), loadGlow(configDir)]);
    res.set('Cache-Control', 'no-store');
    res.json({ teams, tiers });
  }));

  api.post('/photos', wrap(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object') throw new BadRequest('送るデータが空です');
    const team = parseIntStrict(body.team);
    const teams = await loadTeams(configDir);
    if (!teams.some((t) => t.id === team)) throw new BadRequest('チームの番号が正しくありません');
    const score = body.score;
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      throw new BadRequest('点数は 0〜100 の整数にしてください');
    }
    const image = decodeJpegDataUrl(body.image);
    const photo = await store.add({ team, score, image });
    res.status(201).json({ photo });
  }));

  api.get('/photos', (req, res, next) => {
    let after = 0;
    if (req.query.after !== undefined) {
      after = parseIntStrict(req.query.after);
      if (Number.isNaN(after)) return next(new BadRequest('after は 0 以上の整数にしてください'));
    }
    res.set('Cache-Control', 'no-store');
    res.json({ photos: store.list({ after }) });
  });

  api.get('/photos/:id.jpg', (req, res, next) => {
    const id = parseIntStrict(req.params.id);
    const photo = Number.isNaN(id) ? null : store.get(id);
    if (!photo) return next(new NotFound());
    res.type('image/jpeg');
    res.sendFile(store.filePathOf(photo), (err) => {
      if (err) next(err);
    });
  });

  api.get('/qr', wrap(async (req, res) => {
    const teams = await loadTeams(configDir);
    const base = baseUrl(req);
    const key = encodeURIComponent(eventKey);
    const items = await Promise.all(teams.map(async (t) => {
      const url = `${base}/e/${key}/team/${t.id}`;
      const qr = await QRCode.toDataURL(url, { margin: 1, width: 320 });
      return { team: t.id, name: t.name, url, qr };
    }));
    res.set('Cache-Control', 'no-store');
    res.json({ items, boardUrl: `${base}/e/${key}/board` });
  }));

  app.use('/api/e/:key', api);

  // ---- エラー ----
  app.use((_req, _res, next) => next(new NotFound()));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof NotFound) {
      return res.status(404).type('text/plain; charset=utf-8').send('見つかりません');
    }
    if (err instanceof BadRequest) {
      return res.status(400).json({ error: err.reason });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(400).json({ error: '画像が大きすぎます（5MB まで）' });
    }
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: '送るデータの形が正しくありません' });
    }
    // 予期しないエラー: ログに書いて 500。サーバー全体は止めない。
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.path.replace(eventKey, '<key>')}:`, err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'サーバーで問題が起きました。もう一度ためしてね' });
  });

  return app;
}
