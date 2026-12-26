// Express のアプリを作る（FR1〜FR7、NFR1、NFR2）
// テストから鍵、保存先、設定の場所を渡せるように、関数として作る。
// 鍵は2種類:
//   管理の鍵（eventKey）     /api/kanri だけ。x-admin-key ヘッダーで受け取り、URL には入れない
//   セッションの鍵           /e/<鍵>/… と /api/e/<鍵>/…。セッションごとに違う（server/sessions.js）
import express from 'express';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createStore } from './store.js';
import { CommentError } from './commenter.js';
import { SessionClosedError, cleanSessionName, parseSessionKey, sessionKey } from './sessions.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const FACE_API_DIR = path.join(ROOT, 'node_modules', '@vladmandic', 'face-api');

// 元の画像は 4MB まで。base64 にすると約 5.6MB で、JSON 全体の上限 5.8MB と
// Lambda の本文の上限 6MB に収まる（NFR2.1、performance-design.md）
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const JSON_BODY_LIMIT = '5.8mb';
const TOO_LARGE_MESSAGE = '画像が大きすぎます（4MB まで）';
const JPEG_DATA_URL_PREFIX = 'data:image/jpeg;base64,';
const MAX_TOPIC_LENGTH = 40;
// LINE で開いても、アプリの中ではなく普通のブラウザで開くようにする印。ほかのアプリでは何も起きない（FR1）
const OPEN_IN_BROWSER = '?openExternalBrowser=1';
// ひとことを作るのは、送ってからこの時間までの写真だけ（前に撮った写真には作らない。FR1.3）
const COMMENT_WINDOW_MS = 10 * 60 * 1000;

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

// お題として使える文字列か（1〜40文字、制御文字なし、空白だけは不可）。
// 設定と受付で同じ確かめを使うので、画面に出たお題が受付で断られることはない。
function isTopic(value) {
  return typeof value === 'string'
    && value.trim() !== ''
    && [...value].length <= MAX_TOPIC_LENGTH
    && !/\p{Cc}/u.test(value);
}

// お題がなくても撮影はできるので、読めないときはログに書いて空の一覧を返す（NFR1）
async function loadTopics(configDir) {
  try {
    const topics = await readJson(path.join(configDir, 'topics.json'));
    if (!Array.isArray(topics)) throw new Error('config/topics.json の形が正しくありません（文字列の配列にしてください）');
    const usable = topics.filter(isTopic);
    if (usable.length < topics.length) {
      console.error(`config/topics.json のお題を ${topics.length - usable.length} 個使いません（1〜${MAX_TOPIC_LENGTH}文字の文字列にしてください）`);
    }
    return usable;
  } catch (err) {
    console.error('お題を読めませんでした:', err.message);
    return [];
  }
}

// 写真に付いてきたお題（FR1.3、NFR5）。ないときは undefined（古い画面からの写真も受け付ける）
function parseTopic(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (!isTopic(value)) throw new BadRequest(`お題は${MAX_TOPIC_LENGTH}文字以内の文字列にしてください`);
  return value;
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
    throw new BadRequest(TOO_LARGE_MESSAGE);
  }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new BadRequest('画像が JPEG ではありません');
  }
  return bytes;
}

// QR と URL の元。publicBaseUrl があればそれ（AWS では CloudFront と API Gateway を通るので、
// 受け取る Host が自分のドメインにならない）、なければ1周目どおり受け取った Host から作る
function baseUrl(req, publicBaseUrl) {
  if (publicBaseUrl) return publicBaseUrl;
  return `${req.protocol}://${req.get('host')}`;
}

function normalizePublicBaseUrl(value) {
  if (value === undefined || value === null || value === '') return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`PUBLIC_BASE_URL が URL の形ではありません: ${value}`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`PUBLIC_BASE_URL は http か https にしてください: ${value}`);
  }
  if (url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error(`PUBLIC_BASE_URL にはパスを付けないでください: ${value}`);
  }
  return url.origin;
}

// ログに出してよい失敗の理由だけを選ぶ（NFR4）。AWS のエラーの文は、アカウントの番号の入った ARN を含むので出さない
function failureReason(err) {
  const parts = [err?.name || 'Error', err?.$metadata?.httpStatusCode, err instanceof CommentError ? err.message : ''];
  return parts.filter(Boolean).join(' ');
}

// ログに書く道。セッションの鍵（/e/ のあと）と管理の鍵を伏せる（NFR1）
function maskKeys(urlPath, eventKey) {
  return urlPath.replace(/(\/e\/)[^/]+/gi, '$1<key>').replaceAll(eventKey, '<key>');
}

// セッションの画面に返す中身。鍵や番号は入れない
const toSessionView = ({ name, status }) => ({ name, status });

// async の route のエラーを error ハンドラーへ渡す
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// eventKey: 管理の鍵
// store: 置き場（つなぎ口は server/store.js の先頭）。
//        渡されなければ1周目どおり手元の data/ に置く（createStore({ dataDir })）。
//        AWS では server/lambda.js が S3 と DynamoDB の置き場（server/aws-store.js）を渡す。
// publicBaseUrl: QR と URL の元（例 https://photo.ntalab.foo）。なければ受け取った Host から作る。
// healthCheck:   渡されたときだけ GET /api/healthz を足す（鍵なし。{"ok":true} だけを返す）。
// commenter:     写真のひとことを作る関数（server/commenter.js の createCommenter）。なければひとことの機能は止まる。
// logger, now:   ひとことの結果のログの出し先と、今の時刻（ミリ秒）
export async function createApp({
  eventKey,
  dataDir,
  configDir = path.join(ROOT, 'config'),
  store: givenStore,
  publicBaseUrl: givenPublicBaseUrl,
  healthCheck,
  commenter,
  logger = console,
  now = Date.now,
}) {
  if (typeof eventKey !== 'string' || eventKey.length < 16) {
    throw new Error('EVENT_KEY は16文字以上にしてください');
  }
  if (healthCheck !== undefined && typeof healthCheck !== 'function') {
    throw new Error('healthCheck は関数にしてください');
  }
  const publicBaseUrl = normalizePublicBaseUrl(givenPublicBaseUrl);
  const store = givenStore || await createStore({ dataDir });
  const app = express();
  app.disable('x-powered-by');
  // ホスティング先の前段（HTTPS）の後ろで動いても、正しい URL を QR にするため
  app.set('trust proxy', true);

  // 家族の写真やデータを含まない、画面の部品だけを鍵なしで配る
  app.use('/static/js', express.static(path.join(PUBLIC_DIR, 'js')));
  app.use('/static/css', express.static(path.join(PUBLIC_DIR, 'css')));
  app.use('/vendor/face-api/dist', express.static(path.join(FACE_API_DIR, 'dist')));
  app.use('/vendor/face-api/model', express.static(path.join(FACE_API_DIR, 'model')));

  // セッションの鍵の確認（ページと API の両方）。合えば res.locals.session に記録を入れる
  const requireSession = wrap(async (req, res, next) => {
    const given = parseSessionKey(req.params.key);
    const session = given && await store.getSession(given.id);
    if (!session || !keyMatches(session.secret, given.secret)) throw new NotFound();
    res.locals.session = session;
    next();
  });

  // 管理の鍵の確認
  function requireAdmin(req, _res, next) {
    next(keyMatches(eventKey, req.get('x-admin-key')) ? undefined : new NotFound());
  }

  const sendPage = (name) => (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(PUBLIC_DIR, name), (err) => {
      if (err) next(err);
    });
  };

  // ---- ページ ----
  app.get('/e/:key/team/:team', requireSession, wrap(async (req, res, next) => {
    const team = parseIntStrict(req.params.team);
    const teams = await loadTeams(configDir);
    if (!teams.some((t) => t.id === team)) throw new NotFound();
    sendPage('team.html')(req, res, next);
  }));
  app.get('/e/:key/board', requireSession, sendPage('board.html'));
  app.get('/e/:key/qr', requireSession, sendPage('qr.html'));
  // 管理の画面。中身は鍵の入力欄だけで、一覧と操作は管理の API が鍵を確かめてから返す（FR1）
  app.get('/kanri', sendPage('kanri.html'));
  // あそびかたの説明。写真も鍵も含まないので、前もって家族に送れるように鍵なしで見せる
  app.get('/asobikata', sendPage('howto.html'));

  // ---- 動いているかの確かめ（鍵なし。配ったあとのスモークテスト用）----
  // 返すのは {"ok":true} だけで、鍵も記録も写真も返さない（reliability-design.md）
  if (healthCheck) {
    app.get('/api/healthz', wrap(async (_req, res) => {
      await healthCheck();
      res.set('Cache-Control', 'no-store');
      res.json({ ok: true });
    }));
  }

  // ---- 管理の API（FR1、FR2、FR4、FR4.2、FR5）----
  const admin = express.Router();
  admin.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  admin.use(requireAdmin);
  admin.use(express.json());

  function toAdminSession(req, session) {
    const { id, name, status, createdAt, closedAt, photos } = session;
    const url = `${baseUrl(req, publicBaseUrl)}/e/${sessionKey(session)}`;
    return { id, name, status, createdAt, closedAt, photos, qrUrl: `${url}/qr${OPEN_IN_BROWSER}`, boardUrl: `${url}/board${OPEN_IN_BROWSER}` };
  }

  admin.get('/sessions', wrap(async (req, res) => {
    const sessions = await store.listSessions();
    res.json({ sessions: sessions.map((session) => toAdminSession(req, session)) });
  }));

  admin.post('/sessions', wrap(async (req, res) => {
    const name = cleanSessionName(req.body?.name);
    if (name === null) throw new BadRequest('名前は1〜30文字にしてください');
    res.status(201).json({ session: toAdminSession(req, await store.createSession({ name })) });
  }));

  // 番号の1つのセッションを変え、変えたあとの記録を返す。ない番号は 404
  const changeSession = (change) => wrap(async (req, res) => {
    const id = parseIntStrict(req.params.id);
    const session = Number.isNaN(id) ? null : await change(id);
    if (!session) throw new NotFound();
    res.json({ session: toAdminSession(req, session) });
  });
  admin.post('/sessions/:id/close', changeSession((id) => store.setSessionStatus(id, 'closed')));
  admin.post('/sessions/:id/reopen', changeSession((id) => store.setSessionStatus(id, 'open')));
  admin.post('/sessions/:id/renew-url', changeSession((id) => store.renewSessionSecret(id)));

  app.use('/api/kanri', admin);

  // ---- セッションの API ----
  const api = express.Router({ mergeParams: true });
  // Lambda では、記録を待っている間に本文が読めなくなる（stream is not readable）。
  // そのため、鍵の形だけを先に確かめ、本文を読んでから、記録の乱数と比べる
  api.use((req, _res, next) => next(parseSessionKey(req.params.key) ? undefined : new NotFound()));
  api.use(express.json({ limit: JSON_BODY_LIMIT }));
  api.use(requireSession);
  // このセッションの写真だけを読み書きする（FR3）
  api.use((_req, res, next) => {
    res.locals.photos = store.photosOf(res.locals.session.id);
    next();
  });

  api.get('/config', wrap(async (_req, res) => {
    const [teams, tiers, topics] = await Promise.all([loadTeams(configDir), loadGlow(configDir), loadTopics(configDir)]);
    res.set('Cache-Control', 'no-store');
    res.json({ teams, tiers, topics, comments: Boolean(commenter), session: toSessionView(res.locals.session) });
  }));

  api.post('/photos', wrap(async (req, res) => {
    // ここで開いていても、記録を書くまでに閉じられることがある。そのときは置き場が同じエラーを投げる（NFR2）
    if (res.locals.session.status !== 'open') throw new SessionClosedError();
    const body = req.body;
    if (!body || typeof body !== 'object') throw new BadRequest('送るデータが空です');
    const team = parseIntStrict(body.team);
    const teams = await loadTeams(configDir);
    if (!teams.some((t) => t.id === team)) throw new BadRequest('チームの番号が正しくありません');
    const score = body.score;
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      throw new BadRequest('点数は 0〜100 の整数にしてください');
    }
    const topic = parseTopic(body.topic);
    const image = decodeJpegDataUrl(body.image);
    const photo = await res.locals.photos.add({ team, score, image, topic });
    res.status(201).json({ photo });
  }));

  api.get('/photos', wrap(async (req, res) => {
    let after = 0;
    if (req.query.after !== undefined) {
      after = parseIntStrict(req.query.after);
      if (Number.isNaN(after)) throw new BadRequest('after は 0 以上の整数にしてください');
    }
    const photos = await res.locals.photos.list({ after });
    res.set('Cache-Control', 'no-store');
    res.json({ photos, session: toSessionView(res.locals.session) });
  }));

  api.get('/photos/:id.jpg', wrap(async (req, res) => {
    const id = parseIntStrict(req.params.id);
    const photo = Number.isNaN(id) ? null : await res.locals.photos.get(id);
    if (!photo) throw new NotFound();
    const image = await res.locals.photos.readImage(photo);
    // 家族の写真なので、途中のキャッシュにもブラウザのキャッシュにも残さない（NFR4.6）
    res.set('Cache-Control', 'private, no-store');
    res.type('image/jpeg');
    res.send(image);
  }));

  // 写真にひとことを足し、足したあとの記録を返す（FR1〜FR1.3）。
  // 失敗しても、ログに書いてひとことなしの記録を返す（画面にエラーを出さない。NFR1）。
  // ログは番号、時間、トークン数、エラーの名前だけ。写真、ひとこと、お題は書かない（NFR4）
  async function addComment(photos, photo) {
    const startedAt = now();
    try {
      // 同時に頼まれても、AI を呼ぶのは印を付けられた1つだけ
      if (!await photos.claimComment(photo.id)) return await photos.get(photo.id) ?? photo;
      const image = await photos.readImage(photo);
      const { comment, topicClear, usage } = await commenter({ image, topic: photo.topic });
      const updated = await photos.setComment(photo.id, { comment, topicClear });
      logger.log(`ひとこと: 写真 ${photo.id} できました ${now() - startedAt}ms 入力 ${usage?.inputTokens} 出力 ${usage?.outputTokens} トークン`);
      return updated;
    } catch (err) {
      logger.error(`ひとこと: 写真 ${photo.id} できませんでした ${now() - startedAt}ms ${failureReason(err)}`);
      return photo;
    }
  }

  // 閉じる直前に送った写真にも付けるので、閉じていても受け付ける（写真は増えない）
  api.post('/photos/:id/comment', wrap(async (req, res) => {
    const { photos } = res.locals;
    const id = parseIntStrict(req.params.id);
    const photo = Number.isNaN(id) ? null : await photos.get(id);
    if (!photo) throw new NotFound();
    const isNew = now() - Date.parse(photo.createdAt) <= COMMENT_WINDOW_MS;
    const canAsk = commenter && !photo.comment && isNew;
    res.set('Cache-Control', 'no-store');
    res.json({ photo: canAsk ? await addComment(photos, photo) : photo });
  }));

  api.get('/qr', wrap(async (req, res) => {
    const teams = await loadTeams(configDir);
    const { session } = res.locals;
    const base = `${baseUrl(req, publicBaseUrl)}/e/${sessionKey(session)}`;
    const items = await Promise.all(teams.map(async (t) => {
      const url = `${base}/team/${t.id}${OPEN_IN_BROWSER}`;
      const qr = await QRCode.toDataURL(url, { margin: 1, width: 320 });
      return { team: t.id, name: t.name, url, qr };
    }));
    res.set('Cache-Control', 'no-store');
    res.json({ items, boardUrl: `${base}/board${OPEN_IN_BROWSER}`, session: toSessionView(session) });
  }));

  app.use('/api/e/:key', api);

  // ---- エラー ----
  app.use((_req, _res, next) => next(new NotFound()));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    // URL の % の書きまちがい（URIError）は、エラーの文に鍵が入るので、ログに書かずに 404 にする（NFR1）
    if (err instanceof NotFound || err instanceof URIError) {
      return res.status(404).type('text/plain; charset=utf-8').send('見つかりません');
    }
    if (err instanceof BadRequest) {
      return res.status(400).json({ error: err.reason });
    }
    if (err instanceof SessionClosedError) {
      return res.status(409).json({ error: 'このセッションは おわりました。写真は送れません', code: 'closed' });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(400).json({ error: TOO_LARGE_MESSAGE });
    }
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: '送るデータの形が正しくありません' });
    }
    // 予期しないエラー: ログに書いて 500。サーバー全体は止めない。
    console.error(`[${new Date().toISOString()}] ${req.method} ${maskKeys(req.path, eventKey)}:`, err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'サーバーで問題が起きました。もう一度ためしてね' });
  });

  return app;
}
