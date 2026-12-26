// セッションと写真の記録の保存と一覧（FR2〜FR6、NFR2）
// 写真の記録: { id, team, score, file, createdAt, topic?, comment?, topicClear? }
//       （topic はお題があるとき、comment は AI のひとことができたとき、topicClear はお題ができていたときだけ）
// photos.json には、AI に頼んだ印 commentRequestedAt も残す（外には返さない）
// - セッションの一覧は <dataDir>/sessions.json。記録の形は server/sessions.js
// - セッション1は <dataDir>/ に、ほかのセッションは <dataDir>/sessions/<番号>/ に、次の2つを置く
//   - 画像: photos/<id>.jpg
//   - 記録の一覧: photos.json
// - 記録は、一時ファイルへ書いてから置き換える
// - 書き込みは、置き場全体で1件ずつ順番に行う（閉じるのと写真の送信のあいだに、すきまを作らない）
// つなぎ口（AWS の置き場と同じ。photosOf のほかは、すべて非同期）:
//   listSessions()               -> [{ ...記録, photos: 枚数 }]（番号の小さい順）
//   createSession({ name })      -> 記録
//   getSession(id)               -> 記録 | null
//   setSessionStatus(id, 'open' | 'closed') / renewSessionSecret(id) -> 記録 | null（ない番号）
//   photosOf(id)                 -> そのセッションの写真の置き場
//     add({ team, score, image, topic? }) / list({ after }) / get(id) / readImage(record)
//     claimComment(id) / setComment(id, { comment, topicClear })
import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { FIRST_SESSION_ID, SessionClosedError, newFirstSession, newSecret, newSession } from './sessions.js';

// 外に返す記録。AI に頼んだ印は出さない
function toPublic({ commentRequestedAt, ...record }) {
  return record;
}

// 配列の入った JSON を読む。ファイルがなければ空。壊れた記録は黙って捨てず、理由をつけて止める
async function readArray(file, what) {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    if (!Array.isArray(parsed)) throw new Error(`${file} の中身が配列ではありません`);
    return parsed;
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw new Error(`${what}を読めませんでした (${file}): ${err.message}`, { cause: err });
  }
}

async function replaceJson(file, value) {
  const tmpFile = `${file}.tmp`;
  await writeFile(tmpFile, JSON.stringify(value, null, 2), 'utf8');
  await rename(tmpFile, file);
}

function createQueue() {
  let queue = Promise.resolve();
  return function serial(task) {
    const run = queue.then(task, task);
    // 失敗しても次の書き込みを止めない
    queue = run.catch(() => {});
    return run;
  };
}

// 1つのセッションの写真の置き場。isOpen() は、書き込みの順番が来たときに確かめる
async function createPhotoStore({ dir, serial, isOpen }) {
  const photosDir = path.join(dir, 'photos');
  const indexFile = path.join(dir, 'photos.json');

  await mkdir(photosDir, { recursive: true });
  let records = await readArray(indexFile, '写真の記録');
  let nextId = records.reduce((max, r) => Math.max(max, Number(r.id) || 0), 0) + 1;

  function add({ team, score, image, topic }) {
    if (!Buffer.isBuffer(image)) {
      return Promise.reject(new Error('add: image は Buffer である必要があります'));
    }
    return serial(async () => {
      if (!isOpen()) throw new SessionClosedError();
      const id = nextId;
      const file = `${id}.jpg`;
      const filePath = path.join(photosDir, file);
      await writeFile(filePath, image);
      const record = { id, team, score, file, createdAt: new Date().toISOString(), ...(topic ? { topic } : {}) };
      const nextRecords = [...records, record];
      try {
        await replaceJson(indexFile, nextRecords);
      } catch (err) {
        // 記録に残せなかった画像は消して、呼び出し元にエラーを返す
        await unlink(filePath).catch((e) => console.error('画像の後片付けに失敗:', e.message));
        throw err;
      }
      records = nextRecords;
      nextId = id + 1;
      return record;
    });
  }

  // 一覧と取得は、AWS の置き場（server/aws-store.js）と同じ形にするため非同期にする
  async function list({ after } = {}) {
    const afterId = Number.isInteger(after) ? after : 0;
    return records.filter((r) => r.id > afterId).map(toPublic);
  }

  async function get(id) {
    const r = records.find((x) => x.id === id);
    return r ? toPublic(r) : null;
  }

  // 1件の記録に項目を足して書き、足したあとの記録を返す（serial の中で呼ぶ）
  async function update(record, fields) {
    const updated = { ...record, ...fields };
    const nextRecords = records.map((r) => (r === record ? updated : r));
    await replaceJson(indexFile, nextRecords);
    records = nextRecords;
    return updated;
  }

  // ひとことを AI に頼む印を付ける。もう頼んでいる・記録がないときは false（1枚につき1回だけ。FR1.3）
  function claimComment(id) {
    return serial(async () => {
      const record = records.find((r) => r.id === id);
      if (!record || record.commentRequestedAt) return false;
      await update(record, { commentRequestedAt: new Date().toISOString() });
      return true;
    });
  }

  // ひとことを記録に足す。topicClear は真のときだけ項目を作る（FR1.2、FR2）
  function setComment(id, { comment, topicClear }) {
    return serial(async () => {
      const record = records.find((r) => r.id === id);
      if (!record) throw new Error(`setComment: 写真 ${id} の記録がありません`);
      return toPublic(await update(record, { comment, ...(topicClear ? { topicClear: true } : {}) }));
    });
  }

  // 画像のバイトを返す（1周目の filePathOf の代わり。S3 でも同じ形で読めるように）
  async function readImage(record) {
    if (!record || typeof record.file !== 'string' || record.file !== path.basename(record.file)) {
      throw new Error('readImage: 記録のファイル名が正しくありません');
    }
    return readFile(path.join(photosDir, record.file));
  }

  return { add, list, get, readImage, claimComment, setComment };
}

export async function createStore({ dataDir }) {
  if (!dataDir || typeof dataDir !== 'string') {
    throw new Error('createStore: dataDir が指定されていません');
  }
  const sessionsFile = path.join(dataDir, 'sessions.json');
  const serial = createQueue();
  const photoStores = new Map(); // セッションの番号 → 写真の置き場
  let sessions = await readArray(sessionsFile, 'セッションの記録');

  const find = (id) => sessions.find((s) => s.id === id);

  async function openPhotos(id) {
    // 前からある写真（セッション1）は、置き場所を動かさない（FR6）
    const dir = id === FIRST_SESSION_ID ? dataDir : path.join(dataDir, 'sessions', String(id));
    photoStores.set(id, await createPhotoStore({ dir, serial, isOpen: () => find(id)?.status === 'open' }));
  }

  await openPhotos(FIRST_SESSION_ID);
  for (const { id } of sessions) if (!photoStores.has(id)) await openPhotos(id);

  // ここから下の save、ensureFirst、update は serial の中で呼ぶ
  async function save(nextSessions) {
    await replaceJson(sessionsFile, nextSessions);
    sessions = nextSessions;
  }

  async function ensureFirst() {
    if (!find(FIRST_SESSION_ID)) await save([newFirstSession(), ...sessions]);
  }

  // change(session) が返した記録に置きかえる。ない番号なら何も作らず null を返す
  function update(id, change) {
    return serial(async () => {
      const session = find(id);
      if (!session) return null;
      const updated = change(session);
      if (updated !== session) await save(sessions.map((s) => (s === session ? updated : s)));
      return { ...updated };
    });
  }

  async function listSessions() {
    await serial(ensureFirst);
    const sorted = [...sessions].sort((a, b) => a.id - b.id);
    return Promise.all(sorted.map(async (s) => ({ ...s, photos: (await photoStores.get(s.id).list()).length })));
  }

  function createSession({ name }) {
    return serial(async () => {
      await ensureFirst();
      const id = Math.max(...sessions.map((s) => s.id)) + 1;
      const session = newSession({ id, name, createdAt: new Date().toISOString() });
      await openPhotos(id);
      await save([...sessions, session]);
      return { ...session };
    });
  }

  async function getSession(id) {
    const session = find(id);
    return session ? { ...session } : null;
  }

  // すでにその状態なら、閉じた時刻も変えない
  function setSessionStatus(id, status) {
    return update(id, (session) => {
      if (session.status === status) return session;
      const { closedAt, ...rest } = session;
      return { ...rest, status, ...(status === 'closed' ? { closedAt: new Date().toISOString() } : {}) };
    });
  }

  function renewSessionSecret(id) {
    return update(id, (session) => ({ ...session, secret: newSecret() }));
  }

  function photosOf(id) {
    const store = photoStores.get(id);
    if (!store) throw new Error(`photosOf: セッション ${id} がありません`);
    return store;
  }

  return { listSessions, createSession, getSession, setSessionStatus, renewSessionSecret, photosOf };
}
