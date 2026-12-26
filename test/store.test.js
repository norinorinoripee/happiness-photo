import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, rm, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SessionClosedError } from '../server/sessions.js';
import { createStore } from '../server/store.js';
import { FIRST_SESSION } from './helpers/aws-mocks.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);

async function tempDir(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'happiness-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

// ひらいているセッション1を先に入れて、その写真の置き場を返す
async function openPhotos(dataDir) {
  await writeFile(path.join(dataDir, 'sessions.json'), JSON.stringify([FIRST_SESSION]), 'utf8');
  return (await createStore({ dataDir })).photosOf(1);
}

test('FR5: 保存した写真と点数が、ストアを作り直しても残っている', async (t) => {
  const dataDir = await tempDir(t);
  const store1 = await openPhotos(dataDir);
  const saved = await store1.add({ team: 2, score: 87, image: JPEG });

  const store2 = await openPhotos(dataDir);
  const all = await store2.list();
  assert.equal(all.length, 1);
  assert.equal(all[0].id, saved.id);
  assert.equal(all[0].team, 2);
  assert.equal(all[0].score, 87);
  assert.equal(all[0].file, saved.file);
  assert.ok(!Number.isNaN(Date.parse(all[0].createdAt)));
  const bytes = await readFile(path.join(dataDir, 'photos', all[0].file));
  assert.deepEqual(bytes, JPEG);

  // 作り直した後も番号が重ならない
  const next = await store2.add({ team: 1, score: 10, image: JPEG });
  assert.ok(next.id > saved.id);
});

test('FR1.3: お題はストアを作り直しても残る。お題のない写真の記録には topic の項目がない', async (t) => {
  const dataDir = await tempDir(t);
  const store = await openPhotos(dataDir);
  await store.add({ team: 1, score: 82, image: JPEG, topic: 'みんなで へんがお！' });
  await store.add({ team: 1, score: 50, image: JPEG });

  const [withTopic, without] = await (await openPhotos(dataDir)).list();
  assert.equal(withTopic.topic, 'みんなで へんがお！');
  assert.deepEqual(Object.keys(without), ['id', 'team', 'score', 'file', 'createdAt']);
});

test('FR4: after を付けると、それより新しい写真だけが返る', async (t) => {
  const dataDir = await tempDir(t);
  const store = await openPhotos(dataDir);
  const a = await store.add({ team: 1, score: 10, image: JPEG });
  const b = await store.add({ team: 2, score: 50, image: JPEG });
  const c = await store.add({ team: 3, score: 95, image: JPEG });

  assert.deepEqual((await store.list({ after: a.id })).map((r) => r.id), [b.id, c.id]);
  assert.deepEqual(await store.list({ after: c.id }), []);
  assert.equal((await store.list()).length, 3);
});

test('同時に送られても1件ずつ順番に保存され、記録が欠けない', async (t) => {
  const dataDir = await tempDir(t);
  const store = await openPhotos(dataDir);
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) => store.add({ team: (i % 4) + 1, score: i, image: JPEG })),
  );
  assert.equal(new Set(results.map((r) => r.id)).size, 8);
  const reopened = await openPhotos(dataDir);
  assert.equal((await reopened.list()).length, 8);
});

test('壊れた photos.json は黙って捨てずにエラーにする', async (t) => {
  const dataDir = await tempDir(t);
  const { writeFile } = await import('node:fs/promises');
  await writeFile(path.join(dataDir, 'photos.json'), '{not json', 'utf8');
  await assert.rejects(createStore({ dataDir }), /写真の記録を読めませんでした/);
});

test('FR2: readImage は記録の画像のバイトを返し、get は番号で記録を返す', async (t) => {
  const dataDir = await tempDir(t);
  const store = await openPhotos(dataDir);
  const saved = await store.add({ team: 4, score: 70, image: JPEG });

  const record = await store.get(saved.id);
  assert.deepEqual(record, saved);
  assert.deepEqual(await store.readImage(record), JPEG);
  assert.equal(await store.get(saved.id + 1), null);
});

test('readImage は記録のファイル名がフォルダの外を指すときは読まない', async (t) => {
  const dataDir = await tempDir(t);
  const store = await openPhotos(dataDir);
  await assert.rejects(store.readImage({ id: 1, file: '../photos.json' }), /ファイル名が正しくありません/);
  await assert.rejects(store.readImage({ id: 1 }), /ファイル名が正しくありません/);
  await assert.rejects(store.readImage(null), /ファイル名が正しくありません/);
});

test('FR1.2, FR1.3: ひとことを頼めるのは1枚につき1回だけ。ひとことは作り直しても残り、頼んだ印は外に出ない', async (t) => {
  const dataDir = await tempDir(t);
  const store = await openPhotos(dataDir);
  const saved = await store.add({ team: 1, score: 82, image: JPEG, topic: 'ばんざい！' });
  const other = await store.add({ team: 1, score: 50, image: JPEG });

  const claims = await Promise.all([store.claimComment(saved.id), store.claimComment(saved.id), store.claimComment(saved.id)]);
  assert.deepEqual(claims.sort(), [false, false, true]);
  assert.deepEqual(await store.get(saved.id), saved); // 頼んだだけでは、返す記録は変わらない

  const updated = await store.setComment(saved.id, { comment: 'きまったー！', topicClear: true });
  assert.deepEqual(updated, { ...saved, comment: 'きまったー！', topicClear: true });
  await store.setComment(other.id, { comment: 'いいかおー！', topicClear: false });

  const reopened = await openPhotos(dataDir);
  assert.deepEqual(await reopened.list(), [updated, { ...other, comment: 'いいかおー！' }]);
  assert.equal(await reopened.claimComment(saved.id), false);

  assert.equal(await store.claimComment(99), false);
  await assert.rejects(store.setComment(99, { comment: 'x' }), /記録がありません/);
});

test('readImage は画像のファイルがなくなっていたらエラーにする（黙って空を返さない）', async (t) => {
  const dataDir = await tempDir(t);
  const store = await openPhotos(dataDir);
  const saved = await store.add({ team: 1, score: 5, image: JPEG });
  await unlink(path.join(dataDir, 'photos', saved.file));
  await assert.rejects(store.readImage(saved), { code: 'ENOENT' });
});

// ---- セッション ----

test('FR6: 前からある data/ の写真は「これまでのテスト」で見え、記録は書きかわらない', async (t) => {
  const dataDir = await tempDir(t);
  const old = JSON.stringify([{ id: 1, team: 2, score: 60, file: '1.jpg', createdAt: '2026-12-20T00:00:00.000Z' }]);
  await mkdir(path.join(dataDir, 'photos'));
  await writeFile(path.join(dataDir, 'photos', '1.jpg'), JPEG);
  await writeFile(path.join(dataDir, 'photos.json'), old, 'utf8');

  const sessions = await createStore({ dataDir });
  const [first, ...others] = await sessions.listSessions();
  assert.deepEqual(others, []);
  const { secret, ...rest } = first;
  assert.match(secret, /^[0-9a-f]{32}$/);
  assert.deepEqual(rest, { id: 1, name: 'これまでのテスト', status: 'open', photos: 1 });
  assert.deepEqual(await (await createStore({ dataDir })).listSessions(), [first]);
  assert.equal(await readFile(path.join(dataDir, 'photos.json'), 'utf8'), old);
  assert.deepEqual(await sessions.photosOf(1).readImage(await sessions.photosOf(1).get(1)), JPEG);
});

test('FR2, FR3: 作ったセッションは作り直しても残り、写真は番号が同じでも混ざらない', async (t) => {
  const dataDir = await tempDir(t);
  const before = await createStore({ dataDir });
  const [ane, shogatsu] = await Promise.all(['姉テスト', 'お正月'].map((name) => before.createSession({ name })));
  assert.deepEqual([ane.id, shogatsu.id], [2, 3]);
  assert.notEqual(ane.secret, shogatsu.secret);
  const inAne = await before.photosOf(2).add({ team: 1, score: 10, image: JPEG });
  const other = Buffer.concat([JPEG, JPEG]);
  const inShogatsu = await before.photosOf(3).add({ team: 1, score: 99, image: other });
  assert.deepEqual([inAne.id, inShogatsu.id], [1, 1]);

  const sessions = await createStore({ dataDir });
  assert.deepEqual((await sessions.listSessions()).map((s) => [s.id, s.name, s.photos]),
    [[1, 'これまでのテスト', 0], [2, '姉テスト', 1], [3, 'お正月', 1]]);
  assert.deepEqual(await sessions.getSession(2), ane);
  assert.deepEqual(await sessions.photosOf(2).list(), [inAne]);
  assert.deepEqual(await sessions.photosOf(3).readImage(inShogatsu), other);
  assert.deepEqual(await sessions.photosOf(1).list(), []);
  assert.equal(await sessions.photosOf(1).get(1), null);
});

test('FR4, FR4.2, FR5: 閉じると足せず画像も残らない。また開くと足せる。同じ操作で時刻は変わらない。URL は乱数だけが変わる', async (t) => {
  const dataDir = await tempDir(t);
  const store = await openPhotos(dataDir);
  await store.add({ team: 1, score: 10, image: JPEG });
  const sessions = await createStore({ dataDir });
  const closed = await sessions.setSessionStatus(1, 'closed');
  assert.ok(!Number.isNaN(Date.parse(closed.closedAt)));
  assert.deepEqual(await sessions.setSessionStatus(1, 'closed'), closed);
  await assert.rejects(sessions.photosOf(1).add({ team: 1, score: 20, image: JPEG }), SessionClosedError);
  assert.deepEqual(await readdir(path.join(dataDir, 'photos')), ['1.jpg']);
  assert.equal((await sessions.photosOf(1).list()).length, 1);

  assert.deepEqual(await sessions.setSessionStatus(1, 'open'), FIRST_SESSION); // closedAt は消える
  assert.equal((await sessions.photosOf(1).add({ team: 1, score: 20, image: JPEG })).id, 2);

  const renewed = await sessions.renewSessionSecret(1);
  assert.notEqual(renewed.secret, FIRST_SESSION.secret);
  assert.deepEqual({ ...renewed, secret: FIRST_SESSION.secret }, FIRST_SESSION);
  assert.deepEqual(await (await createStore({ dataDir })).getSession(1), renewed);
});

test('NFR2: 画像を置いたあとに閉じられても、記録と画像は片方だけにならない。閉じたあとに写真は増えない', async (t) => {
  const dataDir = await tempDir(t);
  await openPhotos(dataDir);
  const sessions = await createStore({ dataDir });
  const photos = sessions.photosOf(1);
  const image = path.join(dataDir, 'photos', '1.jpg');

  // 送信が先：画像が置かれたのを見てから閉じる。写真を書き終わるまで、閉じるのが待つ
  const adding = photos.add({ team: 1, score: 10, image: JPEG });
  while (!await access(image).then(() => true, () => false)) await new Promise((resolve) => setImmediate(resolve));
  const closing = sessions.setSessionStatus(1, 'closed').then(async () => (await photos.list()).length);
  const late = photos.add({ team: 1, score: 20, image: JPEG }); // 閉じるのが先
  assert.equal((await adding).id, 1);
  assert.equal(await closing, 1);
  await assert.rejects(late, SessionClosedError);
  assert.equal((await photos.list()).length, 1);
  assert.deepEqual(await readdir(path.join(dataDir, 'photos')), ['1.jpg']);
});

test('FR5: ない番号の操作は null で、セッションを作らない。壊れた sessions.json は黙って捨てない', async (t) => {
  const dataDir = await tempDir(t);
  await openPhotos(dataDir);
  const sessions = await createStore({ dataDir });
  assert.equal(await sessions.getSession(9), null);
  assert.equal(await sessions.setSessionStatus(9, 'closed'), null);
  assert.equal(await sessions.renewSessionSecret(9), null);
  assert.throws(() => sessions.photosOf(9), /セッション 9 がありません/);
  assert.deepEqual((await sessions.listSessions()).map((s) => s.id), [1]);

  await writeFile(path.join(dataDir, 'sessions.json'), '{not json', 'utf8');
  await assert.rejects(createStore({ dataDir }), /セッションの記録を読めませんでした/);
});
