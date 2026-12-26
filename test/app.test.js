import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile, readFile, cp, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createApp, MAX_IMAGE_BYTES } from '../server/app.js';
import { createAwsStore } from '../server/aws-store.js';
import { CommentError } from '../server/commenter.js';
import { FIRST_SESSION, SESSION_KEY, TEST_KEY, createMockS3, createMockDynamo, seedSession } from './helpers/aws-mocks.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = SESSION_KEY; // セッション1の鍵
const ADMIN_KEY = TEST_KEY; // 管理の鍵
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
const jpegDataUrl = (buf = JPEG) => `data:image/jpeg;base64,${buf.toString('base64')}`;

// 一時フォルダに保存先と設定のコピーを作り、本番の data/ と config/ は使わない。
// 鍵の決まったセッション1を先に入れておく
async function startServer(t, options = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'happiness-app-'));
  const dataDir = path.join(dir, 'data');
  const configDir = path.join(dir, 'config');
  await cp(path.join(ROOT, 'config'), configDir, { recursive: true });
  await mkdir(dataDir);
  await writeFile(path.join(dataDir, 'sessions.json'), JSON.stringify([FIRST_SESSION]), 'utf8');
  const app = await createApp({ eventKey: ADMIN_KEY, dataDir, configDir, ...options });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, dataDir, configDir };
}

function postPhoto(base, body, key = KEY) {
  return fetch(`${base}/api/e/${key}/photos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function savedCount(dataDir) {
  try {
    return JSON.parse(await readFile(path.join(dataDir, 'photos.json'), 'utf8')).length;
  } catch (err) {
    if (err.code === 'ENOENT') return 0;
    throw err;
  }
}

test('FR1.1, FR4: 正しい鍵とチームで写真を送ると保存され、一覧に出る。チームは URL のチームになる', async (t) => {
  const { base } = await startServer(t);

  const page = await fetch(`${base}/e/${KEY}/team/3`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /data-testid="capture-button"/);

  // 撮影ページ（/team/3）が URL から決めたチーム 3 を送る
  const res = await postPhoto(base, { team: 3, score: 88, image: jpegDataUrl() });
  assert.equal(res.status, 201);
  const { photo } = await res.json();
  assert.equal(photo.team, 3);
  assert.equal(photo.score, 88);

  const list = await (await fetch(`${base}/api/e/${KEY}/photos?after=0`)).json();
  assert.equal(list.photos.length, 1);
  assert.equal(list.photos[0].id, photo.id);
  assert.equal(list.photos[0].team, 3);

  const newer = await (await fetch(`${base}/api/e/${KEY}/photos?after=${photo.id}`)).json();
  assert.deepEqual(newer.photos, []);

  const img = await fetch(`${base}/api/e/${KEY}/photos/${photo.id}.jpg`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), JPEG);

  const board = await fetch(`${base}/e/${KEY}/board`);
  assert.equal(board.status, 200);
  const qr = await (await fetch(`${base}/api/e/${KEY}/qr`)).json();
  assert.equal(qr.items.length, 4);
  assert.match(qr.items[0].url, new RegExp(`/e/${KEY}/team/1\\?openExternalBrowser=1$`));
  // QR の中身も、同じ URL
  assert.equal(qr.items[0].qr, await QRCode.toDataURL(qr.items[0].url, { margin: 1, width: 320 }));
});

test('NFR4: 鍵が違うと、ページも API も 404 になる', async (t) => {
  const { base, dataDir } = await startServer(t);
  const wrong = 'wrong-key-0123456789abcdef';
  const urls = [
    `/e/${wrong}/team/1`,
    `/e/${wrong}/board`,
    `/e/${wrong}/qr`,
    `/api/e/${wrong}/config`,
    `/api/e/${wrong}/photos`,
    `/api/e/${wrong}/photos/1.jpg`,
    `/api/e/${wrong}/qr`,
  ];
  for (const u of urls) {
    const res = await fetch(base + u);
    assert.equal(res.status, 404, u);
  }
  const post = await postPhoto(base, { team: 1, score: 50, image: jpegDataUrl() }, wrong);
  assert.equal(post.status, 404);
  assert.equal(await savedCount(dataDir), 0);
});

test('FR1.1, FR2: チームが 1〜4 以外、点数が範囲外、画像が JPEG でないと 400 になり、何も保存されない', async (t) => {
  const { base, dataDir } = await startServer(t);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const bad = [
    { team: 0, score: 50, image: jpegDataUrl() },
    { team: 5, score: 50, image: jpegDataUrl() },
    { team: 'x', score: 50, image: jpegDataUrl() },
    { team: 1, score: 101, image: jpegDataUrl() },
    { team: 1, score: -1, image: jpegDataUrl() },
    { team: 1, score: 50.5, image: jpegDataUrl() },
    { team: 1, score: 50, image: `data:image/png;base64,${png.toString('base64')}` },
    { team: 1, score: 50, image: `data:image/jpeg;base64,${png.toString('base64')}` },
    { team: 1, score: 50 },
  ];
  for (const body of bad) {
    const res = await postPhoto(base, body);
    assert.equal(res.status, 400, JSON.stringify({ ...body, image: body.image?.slice(0, 30) }));
    const json = await res.json();
    assert.equal(typeof json.error, 'string');
  }
  // 5MB を超える JPEG
  const big = Buffer.alloc(5 * 1024 * 1024 + 1);
  JPEG.copy(big);
  const resBig = await postPhoto(base, { team: 1, score: 50, image: jpegDataUrl(big) });
  assert.equal(resBig.status, 400);

  assert.equal(await savedCount(dataDir), 0);
  const files = await readdir(path.join(dataDir, 'photos'));
  assert.deepEqual(files, []);

  const page = await fetch(`${base}/e/${KEY}/team/9`);
  assert.equal(page.status, 404);
});

test('FR3.1: 設定の API が config/glow.json を読み直して返す（ファイルを変えると返る値が変わる）', async (t) => {
  const { base, configDir } = await startServer(t);
  const first = await (await fetch(`${base}/api/e/${KEY}/config`)).json();
  assert.equal(first.tiers.length, 4);
  assert.equal(first.teams.length, 4);

  const changed = { tiers: [{ min: 0, label: 'ためし', color: '#000000', level: 0 }, { min: 50, label: 'ぴかぴか', color: '#ff0000', level: 3 }] };
  await writeFile(path.join(configDir, 'glow.json'), JSON.stringify(changed), 'utf8');
  const second = await (await fetch(`${base}/api/e/${KEY}/config`)).json();
  assert.deepEqual(second.tiers, changed.tiers);

  // 設定が壊れていたら 500 と短い説明を返し、サーバーは動き続ける
  await writeFile(path.join(configDir, 'glow.json'), '{broken', 'utf8');
  const origError = console.error;
  console.error = () => {};
  try {
    const broken = await fetch(`${base}/api/e/${KEY}/config`);
    assert.equal(broken.status, 500);
    assert.equal(typeof (await broken.json()).error, 'string');
  } finally {
    console.error = origError;
  }
  const still = await fetch(`${base}/api/e/${KEY}/photos`);
  assert.equal(still.status, 200);
});

test('FR1.3, NFR5: お題を付けて送ると一覧に出る。お題のない写真（古い画面）も受け付け、topic の項目は作らない', async (t) => {
  const { base } = await startServer(t);
  const shot = { team: 1, score: 82, image: jpegDataUrl() };
  const longest = 'あ'.repeat(40);
  for (const topic of ['みんなで へんがお！', '<b>ピース</b>', longest, undefined, null, '']) {
    assert.equal((await postPhoto(base, { ...shot, topic })).status, 201, String(topic));
  }
  const { photos } = await (await fetch(`${base}/api/e/${KEY}/photos`)).json();
  assert.deepEqual(photos.slice(0, 3).map((p) => p.topic), ['みんなで へんがお！', '<b>ピース</b>', longest]);
  for (const photo of photos.slice(3)) assert.ok(!('topic' in photo));
});

test('NFR5: お題が文字列でない・41文字・制御文字入りだと 400 になり、保存されない', async (t) => {
  const { base, dataDir } = await startServer(t);
  for (const topic of [123, true, ['ピース'], { a: 1 }, 'あ'.repeat(41), 'ピース\nピース', '\u0000']) {
    const res = await postPhoto(base, { team: 1, score: 82, image: jpegDataUrl(), topic });
    assert.equal(res.status, 400, JSON.stringify(topic));
    assert.match((await res.json()).error, /40文字以内/);
  }
  assert.equal(await savedCount(dataDir), 0);
});

test('FR1.2: 設定の API がお題の一覧を返す。最初は20個で、ファイルを変えると変わる', async (t) => {
  const { base, configDir } = await startServer(t);
  const getTopics = async () => (await (await fetch(`${base}/api/e/${KEY}/config`)).json()).topics;
  const first = await getTopics();
  assert.equal(new Set(first).size, 20);
  assert.ok(first.includes('みんなで へんがお！'));

  await writeFile(path.join(configDir, 'topics.json'), '["ジャンプ！"]', 'utf8');
  assert.deepEqual(await getTopics(), ['ジャンプ！']);
});

test('NFR1: topics.json がない・壊れている・形が違うときは、ログに書いてお題なしで続け、写真も送れる', async (t) => {
  const { base, configDir } = await startServer(t);
  const logged = t.mock.method(console, 'error', () => {});
  const file = path.join(configDir, 'topics.json');
  const readConfig = async () => {
    const res = await fetch(`${base}/api/e/${KEY}/config`);
    assert.equal(res.status, 200);
    return res.json();
  };

  // 使えないお題だけを外す
  await writeFile(file, JSON.stringify(['ピース！', 5, '', 'あ'.repeat(41), 'あ\nい']), 'utf8');
  assert.deepEqual((await readConfig()).topics, ['ピース！']);
  assert.equal(logged.mock.callCount(), 1);

  for (const text of ['{broken', '{"topics":["ピース！"]}']) {
    await writeFile(file, text, 'utf8');
    assert.deepEqual((await readConfig()).topics, []);
  }
  await rm(file);
  const config = await readConfig();
  assert.deepEqual(config.topics, []);
  assert.equal(config.tiers.length, 4);
  assert.equal(logged.mock.callCount(), 4);
  assert.equal((await postPhoto(base, { team: 1, score: 50, image: jpegDataUrl() })).status, 201);
});

test('EVENT_KEY が16文字より短いとアプリを作らない', async () => {
  await assert.rejects(createApp({ eventKey: 'short', dataDir: path.join(os.tmpdir(), 'unused') }), /16文字以上/);
});

// 先頭を JPEG にした、決まった大きさの画像
function jpegOfSize(bytes) {
  const buf = Buffer.alloc(bytes);
  JPEG.copy(buf);
  return buf;
}

test('NFR2.1: 4MB ちょうどの画像は受け付ける（201）', async (t) => {
  const { base, dataDir } = await startServer(t);
  assert.equal(MAX_IMAGE_BYTES, 4 * 1024 * 1024);
  const res = await postPhoto(base, { team: 1, score: 77, image: jpegDataUrl(jpegOfSize(MAX_IMAGE_BYTES)) });
  assert.equal(res.status, 201);
  assert.equal(await savedCount(dataDir), 1);
});

test('NFR2.1: 4MB を 1 バイトでも超える画像は 400 と「4MB まで」になり、保存されない', async (t) => {
  const { base, dataDir } = await startServer(t);
  const res = await postPhoto(base, { team: 1, score: 77, image: jpegDataUrl(jpegOfSize(MAX_IMAGE_BYTES + 1)) });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, '画像が大きすぎます（4MB まで）');
  // JSON 全体が 5.8MB を超えたときも同じ言葉
  const huge = await postPhoto(base, { team: 1, score: 77, image: jpegDataUrl(jpegOfSize(4.5 * 1024 * 1024)) });
  assert.equal(huge.status, 400);
  assert.match((await huge.json()).error, /4MB まで/);
  assert.equal(await savedCount(dataDir), 0);
});

test('FR3: publicBaseUrl があるときは、QR と中央端末の URL をそれで作る（受け取った Host は使わない）', async (t) => {
  const { base } = await startServer(t, { publicBaseUrl: 'https://photo.example.test/' });
  const qr = await (await fetch(`${base}/api/e/${KEY}/qr`, { headers: { 'X-Forwarded-Host': 'abc.execute-api.example' } })).json();
  assert.equal(qr.items[0].url, `https://photo.example.test/e/${KEY}/team/1?openExternalBrowser=1`);
  assert.equal(qr.items[3].url, `https://photo.example.test/e/${KEY}/team/4?openExternalBrowser=1`);
  assert.equal(qr.boardUrl, `https://photo.example.test/e/${KEY}/board?openExternalBrowser=1`);

  await assert.rejects(createApp({ eventKey: KEY, dataDir: path.join(os.tmpdir(), 'unused'), publicBaseUrl: 'ftp://x' }), /http か https/);
  await assert.rejects(createApp({ eventKey: KEY, dataDir: path.join(os.tmpdir(), 'unused'), publicBaseUrl: 'not a url' }), /URL の形/);
  await assert.rejects(createApp({ eventKey: KEY, dataDir: path.join(os.tmpdir(), 'unused'), publicBaseUrl: 'https://x.test/sub' }), /パス/);
});

test('FR3: publicBaseUrl がないときは、1周目どおり受け取った Host で URL を作る', async (t) => {
  const { base } = await startServer(t);
  const qr = await (await fetch(`${base}/api/e/${KEY}/qr`)).json();
  assert.equal(qr.items[0].url, `${base}/e/${KEY}/team/1?openExternalBrowser=1`);
  assert.equal(qr.boardUrl, `${base}/e/${KEY}/board?openExternalBrowser=1`);
});

test('NFR4.6: 写真の返事は Cache-Control: private, no-store。ページと API は no-store のまま', async (t) => {
  const { base } = await startServer(t);
  const { photo } = await (await postPhoto(base, { team: 2, score: 60, image: jpegDataUrl() })).json();
  const img = await fetch(`${base}/api/e/${KEY}/photos/${photo.id}.jpg`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), JPEG);
  const list = await fetch(`${base}/api/e/${KEY}/photos`);
  assert.equal(list.headers.get('cache-control'), 'no-store');
  const missing = await fetch(`${base}/api/e/${KEY}/photos/999.jpg`);
  assert.equal(missing.status, 404);
});

test('FR4.3: healthCheck を渡すと GET /api/healthz が {"ok":true} を返す。失敗なら 500。渡さなければ 404', async (t) => {
  let healthy = true;
  const { base } = await startServer(t, {
    healthCheck: async () => { if (!healthy) throw new Error('表を読めません'); },
  });
  const ok = await fetch(`${base}/api/healthz`);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true });
  assert.equal(ok.headers.get('cache-control'), 'no-store');

  healthy = false;
  const origError = console.error;
  console.error = () => {};
  try {
    const bad = await fetch(`${base}/api/healthz`);
    assert.equal(bad.status, 500);
    assert.ok(!(await bad.text()).includes(ADMIN_KEY));
  } finally {
    console.error = origError;
  }

  const plain = await startServer(t);
  assert.equal((await fetch(`${plain.base}/api/healthz`)).status, 404);
  await assert.rejects(createApp({ eventKey: KEY, dataDir: path.join(os.tmpdir(), 'unused'), healthCheck: 'yes' }), /関数/);
});

const COMMENT = 'ばんざいが きまったー！';

function postComment(base, id, key = KEY) {
  return fetch(`${base}/api/e/${key}/photos/${id}/comment`, { method: 'POST' });
}

// AI を呼ぶ部品を差し替えたサーバー。answer が関数ならそれを呼ぶ
async function startWithCommenter(t, answer, options = {}) {
  const calls = [];
  const logs = [];
  const log = (...args) => logs.push(args.join(' '));
  const server = await startServer(t, {
    commenter: async (input) => {
      calls.push(input);
      return typeof answer === 'function' ? answer(input) : answer;
    },
    logger: { log, error: log },
    ...options,
  });
  const { photo } = await (await postPhoto(server.base, { team: 1, score: 82, image: jpegDataUrl(), topic: 'ばんざい！' })).json();
  return { ...server, calls, logs, photo };
}

const okAnswer = { comment: COMMENT, topicClear: true, usage: { inputTokens: 2100, outputTokens: 90 } };

test('FR1, FR1.3, FR2.2: ひとことを頼むと記録に足して返す。もう一度頼んでも AI は呼ばず、点数は変わらない。ログに文は出ない', async (t) => {
  const { base, calls, logs, photo } = await startWithCommenter(t, okAnswer);
  assert.equal((await (await fetch(`${base}/api/e/${KEY}/config`)).json()).comments, true);

  const res = await postComment(base, photo.id);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const expected = { ...photo, comment: COMMENT, topicClear: true };
  assert.deepEqual((await res.json()).photo, expected);
  assert.deepEqual(calls, [{ image: JPEG, topic: 'ばんざい！' }]);

  assert.deepEqual((await (await postComment(base, photo.id)).json()).photo, expected);
  assert.equal(calls.length, 1);
  const { photos } = await (await fetch(`${base}/api/e/${KEY}/photos`)).json();
  assert.deepEqual(photos, [expected]);

  assert.equal(logs.length, 1);
  assert.match(logs[0], /^ひとこと: 写真 1 できました \d+ms 入力 2100 出力 90 トークン$/);
});

test('FR1.3: 作っている途中にもう一度頼まれても、AI を呼ぶのは1回だけ', async (t) => {
  let finish;
  const waiting = new Promise((resolve) => { finish = () => resolve(okAnswer); });
  const { base, calls, photo } = await startWithCommenter(t, () => waiting);
  const first = postComment(base, photo.id);
  while (calls.length === 0) await new Promise((resolve) => setImmediate(resolve));
  const second = await postComment(base, photo.id);
  assert.equal(second.status, 200);
  assert.deepEqual((await second.json()).photo, photo);
  finish();
  assert.equal((await (await first).json()).photo.comment, COMMENT);
  assert.equal(calls.length, 1);
});

test('NFR1, NFR4: AI が失敗しても 200 でひとことなしの記録を返す。ログは名前と状態だけで、AWS の文やお題は出ない', async (t) => {
  const failures = [
    [Object.assign(new Error('arn:aws:bedrock:ap-northeast-1:123456789012:x ばんざい！'),
      { name: 'AccessDeniedException', $metadata: { httpStatusCode: 403 } }), /できませんでした \d+ms AccessDeniedException 403$/],
    [new CommentError('ひとことが長すぎます'), /できませんでした \d+ms CommentError ひとことが長すぎます$/],
    [new DOMException('timeout', 'TimeoutError'), /できませんでした \d+ms TimeoutError$/],
  ];
  for (const [error, logged] of failures) {
    const { base, logs, photo } = await startWithCommenter(t, () => { throw error; });
    const res = await postComment(base, photo.id);
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).photo, photo);
    assert.equal(logs.length, 1);
    assert.match(logs[0], logged);
    assert.doesNotMatch(logs[0], /123456789012|ばんざい/);
    // そのあとの写真も、今までどおり送れる
    assert.equal((await postPhoto(base, { team: 1, score: 50, image: jpegDataUrl() })).status, 201);
  }
});

test('NFR5, FR1.3, NFR6: 鍵が違う・番号がないと 404。10分をすぎた写真と、機能を止めたときは AI を呼ばずに 200', async (t) => {
  let clock = Date.now();
  const { base, calls, photo } = await startWithCommenter(t, okAnswer, { now: () => clock });
  assert.equal((await postComment(base, photo.id, 'wrong-key-0123456789abcdef')).status, 404);
  for (const id of [99, 'x', '1.5', '-1']) assert.equal((await postComment(base, id)).status, 404, String(id));

  clock = Date.parse(photo.createdAt) + 10 * 60 * 1000 + 1;
  const old = await postComment(base, photo.id);
  assert.equal(old.status, 200);
  assert.deepEqual((await old.json()).photo, photo);
  assert.equal(calls.length, 0);

  const stopped = await startServer(t);
  assert.equal((await (await fetch(`${stopped.base}/api/e/${KEY}/config`)).json()).comments, false);
  const sent = await (await postPhoto(stopped.base, { team: 1, score: 50, image: jpegDataUrl() })).json();
  const res = await postComment(stopped.base, sent.photo.id);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).photo, sent.photo);
});

test('NFR5.2: 置き場を差し替えたアプリ（S3 と DynamoDB の置き場）でも、送る・一覧・画像の取得が動く', async (t) => {
  const s3 = createMockS3();
  const ddb = seedSession(createMockDynamo());
  const store = createAwsStore({ s3, ddb, bucket: 'photos-bucket', table: 'photos-table' });
  const { base, dataDir } = await startServer(t, { store });

  const res = await postPhoto(base, { team: 4, score: 99, image: jpegDataUrl() });
  assert.equal(res.status, 201);
  const { photo } = await res.json();
  assert.equal(photo.id, 1);
  assert.match(photo.file, /^photos\/.+\.jpg$/);

  const list = await (await fetch(`${base}/api/e/${KEY}/photos?after=0`)).json();
  assert.deepEqual(list.photos.map((p) => [p.id, p.team, p.score]), [[1, 4, 99]]);
  const img = await fetch(`${base}/api/e/${KEY}/photos/1.jpg`);
  assert.equal(img.status, 200);
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), JPEG);

  // 手元の data/ には何も書かない
  assert.equal(await savedCount(dataDir), 0);
  assert.equal(s3.objects.size, 1);
});

// ---- セッションと管理 ----

const shot = { team: 1, score: 50, image: jpegDataUrl() };

// 管理の API を呼ぶ。key に null を渡すとヘッダーなし
function callAdmin(base, route, { body, key = ADMIN_KEY, method = 'POST' } = {}) {
  return fetch(`${base}/api/kanri/${route}`, {
    method,
    headers: { ...(key === null ? {} : { 'x-admin-key': key }), 'Content-Type': 'application/json' },
    ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
  });
}

const listSessions = async (base) => (await (await callAdmin(base, 'sessions', { method: 'GET' })).json()).sessions;
const keyOf = (session) => session.qrUrl.match(/\/e\/([^/]+)\/qr\?openExternalBrowser=1$/)[1];

async function makeSession(base, name) {
  const res = await callAdmin(base, 'sessions', { body: { name } });
  assert.equal(res.status, 201);
  const { session } = await res.json();
  return { ...session, key: keyOf(session) };
}

// console.error に出た文を、エラーの中身まで集める
function collectLogs(t) {
  const lines = [];
  t.mock.method(console, 'error', (...args) => lines.push(args.map((a) => (a instanceof Error ? `${a.stack}` : String(a))).join(' ')));
  return lines;
}

test('FR1: 管理の画面は鍵なしで開けるが中身は出ない。鍵なし・違う鍵・セッションの鍵では、一覧も操作も 404', async (t) => {
  const { base } = await startServer(t);
  const page = await fetch(`${base}/kanri`);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const html = await page.text();
  assert.ok(!html.includes(ADMIN_KEY) && !html.includes(FIRST_SESSION.secret) && !html.includes(FIRST_SESSION.name));

  for (const key of [null, '', 'wrong-key-0123456789abcdef', KEY, `${ADMIN_KEY}x`]) {
    const label = String(key);
    assert.equal((await callAdmin(base, 'sessions', { key, method: 'GET' })).status, 404, label);
    assert.equal((await callAdmin(base, 'sessions', { key, body: { name: '姉テスト' } })).status, 404, label);
    for (const action of ['close', 'reopen', 'renew-url']) {
      const res = await callAdmin(base, `sessions/1/${action}`, { key });
      assert.equal(res.status, 404, `${label} ${action}`);
      assert.equal(res.headers.get('cache-control'), 'no-store');
    }
  }
  // 何も変わっていない
  assert.deepEqual((await listSessions(base)).map((s) => [s.id, s.status, keyOf(s)]), [[1, 'open', KEY]]);
});

test('FR2: 名前を付けて作ると、別々の URL で一覧に出る。乱数そのものは返さない。だめな名前は 400', async (t) => {
  const { base } = await startServer(t, { publicBaseUrl: 'https://photo.example.test' });
  const ane = await makeSession(base, ' 姉テスト ');
  const shogatsu = await makeSession(base, 'お正月');
  assert.notEqual(ane.key, shogatsu.key);
  assert.equal(ane.qrUrl, `https://photo.example.test/e/${ane.key}/qr?openExternalBrowser=1`);
  assert.equal(ane.boardUrl, `https://photo.example.test/e/${ane.key}/board?openExternalBrowser=1`);

  const res = await callAdmin(base, 'sessions', { method: 'GET' });
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const text = await res.text();
  assert.ok(!text.includes('"secret"') && !text.includes(ADMIN_KEY));
  assert.deepEqual(JSON.parse(text).sessions.map((s) => [s.id, s.name, s.status, s.photos, Boolean(s.createdAt)]),
    [[1, 'これまでのテスト', 'open', 0, false], [2, '姉テスト', 'open', 0, true], [3, 'お正月', 'open', 0, true]]);

  for (const name of ['', '   ', 'あ'.repeat(31), 'あ\nい', 5, undefined]) {
    const bad = await callAdmin(base, 'sessions', { body: { name } });
    assert.equal(bad.status, 400, JSON.stringify(name));
    assert.match((await bad.json()).error, /1〜30文字/);
  }
  assert.equal((await listSessions(base)).length, 3);
});

test('FR3, FR3.1, FR7: セッションの鍵で3つのページが開き、写真はほかのセッションの一覧にも番号の取得にも出ない。返事に名前が入る', async (t) => {
  const { base } = await startServer(t);
  const { key } = await makeSession(base, '姉テスト');
  for (const page of ['team/1', 'board', 'qr']) {
    const res = await fetch(`${base}/e/${key}/${page}`);
    assert.equal(res.status, 200, page);
    assert.match(await res.text(), /id="session-name"/, page);
    assert.equal((await fetch(`${base}/e/${ADMIN_KEY}/${page}`)).status, 404, `管理の鍵 ${page}`);
  }
  const { photo } = await (await postPhoto(base, shot, key)).json();
  assert.deepEqual((await (await fetch(`${base}/api/e/${KEY}/photos`)).json()).photos, []);
  assert.equal((await fetch(`${base}/api/e/${KEY}/photos/${photo.id}.jpg`)).status, 404);
  assert.equal((await postComment(base, photo.id)).status, 404);
  assert.equal((await fetch(`${base}/api/e/${key}/photos/${photo.id}.jpg`)).status, 200);

  for (const route of ['config', 'photos', 'qr']) {
    const { session } = await (await fetch(`${base}/api/e/${key}/${route}`)).json();
    assert.deepEqual(session, { name: '姉テスト', status: 'open' }, route);
  }
});

test('FR4, FR4.1, FR4.2: 閉じると送信は 409（code: closed）で何も残らず、見るのとひとことはできる。また開くと送れる', async (t) => {
  const { base, dataDir, photo } = await startWithCommenter(t, okAnswer);
  for (let i = 0; i < 2; i++) { // 2回閉じてもエラーにならない
    const res = await callAdmin(base, 'sessions/1/close');
    assert.equal(res.status, 200);
    assert.equal((await res.json()).session.status, 'closed');
  }
  // 本文がおかしくても、先に閉じていることを知らせる
  for (const body of [shot, { team: 99 }, {}]) {
    const refused = await postPhoto(base, body);
    assert.equal(refused.status, 409);
    const json = await refused.json();
    assert.equal(json.code, 'closed');
    assert.equal(typeof json.error, 'string');
  }
  assert.equal(await savedCount(dataDir), 1);
  assert.deepEqual(await readdir(path.join(dataDir, 'photos')), ['1.jpg']);

  for (const page of ['team/1', 'board', 'qr']) assert.equal((await fetch(`${base}/e/${KEY}/${page}`)).status, 200, page);
  const list = await (await fetch(`${base}/api/e/${KEY}/photos`)).json();
  assert.equal(list.photos.length, 1);
  assert.equal(list.session.status, 'closed');
  assert.equal((await fetch(`${base}/api/e/${KEY}/photos/1.jpg`)).status, 200);
  assert.equal((await (await postComment(base, photo.id)).json()).photo.comment, COMMENT);

  assert.equal((await callAdmin(base, 'sessions/1/reopen')).status, 200);
  assert.equal((await (await fetch(`${base}/api/e/${KEY}/config`)).json()).session.status, 'open');
  assert.equal((await postPhoto(base, shot)).status, 201);
});

test('NFR2: 受付を通ったあと、記録を書く前に閉じられても 409 になり、記録も画像も残らない（S3 と DynamoDB）', async (t) => {
  const s3 = createMockS3();
  const ddb = seedSession(createMockDynamo());
  const store = createAwsStore({ s3, ddb, bucket: 'photos-bucket', table: 'photos-table' });
  const { base } = await startServer(t, { store });
  const send = s3.send.bind(s3);
  s3.send = async (command) => {
    const out = await send(command);
    if (command.constructor.name === 'PutObjectCommand') await callAdmin(base, 'sessions/1/close');
    return out;
  };
  const res = await postPhoto(base, shot);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).code, 'closed');
  assert.equal(s3.objects.size, 0);
  assert.deepEqual((await (await fetch(`${base}/api/e/${KEY}/photos`)).json()).photos, []);
});

test('FR5: URL を作り直すと、前の URL は 404、新しい URL は同じ写真を出す。ない番号の操作は 404 で、セッションは増えない', async (t) => {
  const { base } = await startServer(t);
  await postPhoto(base, shot);
  const { session } = await (await callAdmin(base, 'sessions/1/renew-url')).json();
  const newKey = keyOf(session);
  assert.notEqual(newKey, KEY);
  for (const url of [`/e/${KEY}/team/1`, `/e/${KEY}/board`, `/api/e/${KEY}/config`, `/api/e/${KEY}/photos/1.jpg`]) {
    assert.equal((await fetch(base + url)).status, 404, url);
  }
  assert.equal((await postPhoto(base, shot)).status, 404);
  assert.equal((await (await fetch(`${base}/api/e/${newKey}/photos`)).json()).photos.length, 1);
  assert.equal((await fetch(`${base}/api/e/${newKey}/photos/1.jpg`)).status, 200);

  for (const id of ['9', '0', '-1', '1.5', 'x', '99999999999999999999']) {
    for (const action of ['close', 'reopen', 'renew-url']) {
      assert.equal((await callAdmin(base, `sessions/${id}/${action}`)).status, 404, `${id} ${action}`);
    }
  }
  assert.deepEqual((await listSessions(base)).map((s) => s.id), [1]);
});

test('NFR1: セッションの画面と API の返事に、管理の鍵もほかのセッションの鍵も出ない', async (t) => {
  const { base } = await startServer(t);
  const other = await makeSession(base, 'お正月');
  await postPhoto(base, shot);
  for (const url of [
    `/e/${KEY}/team/1`, `/e/${KEY}/board`, `/e/${KEY}/qr`,
    `/api/e/${KEY}/config`, `/api/e/${KEY}/photos`, `/api/e/${KEY}/qr`,
  ]) {
    const res = await fetch(base + url);
    assert.equal(res.status, 200, url);
    const seen = `${await res.text()} ${JSON.stringify([...res.headers])}`;
    assert.ok(!seen.includes(ADMIN_KEY), url);
    assert.ok(!seen.includes(other.key), url);
  }
});

test('NFR1: エラーのログに、管理の鍵もセッションの鍵も出ない（/E/ の大文字も）', async (t) => {
  const { base, configDir } = await startServer(t);
  await writeFile(path.join(configDir, 'teams.json'), '{broken', 'utf8');
  const lines = collectLogs(t);
  for (const url of [`/e/${KEY}/team/1`, `/E/${KEY}/team/1`, `/api/e/${KEY}/config`, `/API/E/${KEY}/qr`]) {
    assert.equal((await fetch(base + url)).status, 500, url);
  }
  assert.equal(lines.length, 4);
  for (const line of lines) assert.match(line, /\/e\/<key>\//i);
  assert.ok(!lines.join('\n').includes(FIRST_SESSION.secret));
  assert.ok(!lines.join('\n').includes(ADMIN_KEY));
});

test('NFR1: % の書きまちがい・桁の大きい番号・形の違う鍵は、ログに何も書かずに 404', async (t) => {
  const { base } = await startServer(t);
  const lines = collectLogs(t);
  const { secret } = FIRST_SESSION;
  for (const key of [`${KEY}%`, `%E0%A4%A`, `99999999999999999999-${secret}`, `999999999-${secret}`, `01-${secret}`, `1-${secret.toUpperCase()}`, `2-${secret}`, `1-${'0'.repeat(32)}`]) {
    for (const url of [`/e/${key}/board`, `/api/e/${key}/config`]) {
      const res = await fetch(base + url);
      assert.equal(res.status, 404, url);
      assert.equal(await res.text(), '見つかりません');
    }
  }
  assert.deepEqual(lines, []);
});

test('カメラ FR1.1: 普通のブラウザで開く印が付いた URL でも、3つのページが開く。鍵が違えば 404 のまま', async (t) => {
  const { base } = await startServer(t);
  for (const page of ['team/1', 'board', 'qr']) {
    assert.equal((await fetch(`${base}/e/${KEY}/${page}?openExternalBrowser=1`)).status, 200, page);
    assert.equal((await fetch(`${base}/e/wrong-key-0123456789/${page}?openExternalBrowser=1`)).status, 404, page);
  }
});
