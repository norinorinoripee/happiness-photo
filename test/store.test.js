import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);

async function tempDir(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'happiness-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('FR5: 保存した写真と点数が、ストアを作り直しても残っている', async (t) => {
  const dataDir = await tempDir(t);
  const store1 = await createStore({ dataDir });
  const saved = await store1.add({ team: 2, score: 87, image: JPEG });

  const store2 = await createStore({ dataDir });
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
  const store = await createStore({ dataDir });
  await store.add({ team: 1, score: 82, image: JPEG, topic: 'みんなで へんがお！' });
  await store.add({ team: 1, score: 50, image: JPEG });

  const [withTopic, without] = await (await createStore({ dataDir })).list();
  assert.equal(withTopic.topic, 'みんなで へんがお！');
  assert.deepEqual(Object.keys(without), ['id', 'team', 'score', 'file', 'createdAt']);
});

test('FR4: after を付けると、それより新しい写真だけが返る', async (t) => {
  const dataDir = await tempDir(t);
  const store = await createStore({ dataDir });
  const a = await store.add({ team: 1, score: 10, image: JPEG });
  const b = await store.add({ team: 2, score: 50, image: JPEG });
  const c = await store.add({ team: 3, score: 95, image: JPEG });

  assert.deepEqual((await store.list({ after: a.id })).map((r) => r.id), [b.id, c.id]);
  assert.deepEqual(await store.list({ after: c.id }), []);
  assert.equal((await store.list()).length, 3);
});

test('同時に送られても1件ずつ順番に保存され、記録が欠けない', async (t) => {
  const dataDir = await tempDir(t);
  const store = await createStore({ dataDir });
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) => store.add({ team: (i % 4) + 1, score: i, image: JPEG })),
  );
  assert.equal(new Set(results.map((r) => r.id)).size, 8);
  const reopened = await createStore({ dataDir });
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
  const store = await createStore({ dataDir });
  const saved = await store.add({ team: 4, score: 70, image: JPEG });

  const record = await store.get(saved.id);
  assert.deepEqual(record, saved);
  assert.deepEqual(await store.readImage(record), JPEG);
  assert.equal(await store.get(saved.id + 1), null);
});

test('readImage は記録のファイル名がフォルダの外を指すときは読まない', async (t) => {
  const dataDir = await tempDir(t);
  const store = await createStore({ dataDir });
  await assert.rejects(store.readImage({ id: 1, file: '../photos.json' }), /ファイル名が正しくありません/);
  await assert.rejects(store.readImage({ id: 1 }), /ファイル名が正しくありません/);
  await assert.rejects(store.readImage(null), /ファイル名が正しくありません/);
});

test('FR1.2, FR1.3: ひとことを頼めるのは1枚につき1回だけ。ひとことは作り直しても残り、頼んだ印は外に出ない', async (t) => {
  const dataDir = await tempDir(t);
  const store = await createStore({ dataDir });
  const saved = await store.add({ team: 1, score: 82, image: JPEG, topic: 'ばんざい！' });
  const other = await store.add({ team: 1, score: 50, image: JPEG });

  const claims = await Promise.all([store.claimComment(saved.id), store.claimComment(saved.id), store.claimComment(saved.id)]);
  assert.deepEqual(claims.sort(), [false, false, true]);
  assert.deepEqual(await store.get(saved.id), saved); // 頼んだだけでは、返す記録は変わらない

  const updated = await store.setComment(saved.id, { comment: 'きまったー！', topicClear: true });
  assert.deepEqual(updated, { ...saved, comment: 'きまったー！', topicClear: true });
  await store.setComment(other.id, { comment: 'いいかおー！', topicClear: false });

  const reopened = await createStore({ dataDir });
  assert.deepEqual(await reopened.list(), [updated, { ...other, comment: 'いいかおー！' }]);
  assert.equal(await reopened.claimComment(saved.id), false);

  assert.equal(await store.claimComment(99), false);
  await assert.rejects(store.setComment(99, { comment: 'x' }), /記録がありません/);
});

test('readImage は画像のファイルがなくなっていたらエラーにする（黙って空を返さない）', async (t) => {
  const dataDir = await tempDir(t);
  const store = await createStore({ dataDir });
  const saved = await store.add({ team: 1, score: 5, image: JPEG });
  await unlink(path.join(dataDir, 'photos', saved.file));
  await assert.rejects(store.readImage(saved), { code: 'ENOENT' });
});
