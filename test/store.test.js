import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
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
  const all = store2.list();
  assert.equal(all.length, 1);
  assert.equal(all[0].id, saved.id);
  assert.equal(all[0].team, 2);
  assert.equal(all[0].score, 87);
  assert.equal(all[0].file, saved.file);
  assert.ok(!Number.isNaN(Date.parse(all[0].createdAt)));
  const bytes = await readFile(store2.filePathOf(all[0]));
  assert.deepEqual(bytes, JPEG);

  // 作り直した後も番号が重ならない
  const next = await store2.add({ team: 1, score: 10, image: JPEG });
  assert.ok(next.id > saved.id);
});

test('FR4: after を付けると、それより新しい写真だけが返る', async (t) => {
  const dataDir = await tempDir(t);
  const store = await createStore({ dataDir });
  const a = await store.add({ team: 1, score: 10, image: JPEG });
  const b = await store.add({ team: 2, score: 50, image: JPEG });
  const c = await store.add({ team: 3, score: 95, image: JPEG });

  assert.deepEqual(store.list({ after: a.id }).map((r) => r.id), [b.id, c.id]);
  assert.deepEqual(store.list({ after: c.id }), []);
  assert.equal(store.list().length, 3);
});

test('同時に送られても1件ずつ順番に保存され、記録が欠けない', async (t) => {
  const dataDir = await tempDir(t);
  const store = await createStore({ dataDir });
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) => store.add({ team: (i % 4) + 1, score: i, image: JPEG })),
  );
  assert.equal(new Set(results.map((r) => r.id)).size, 8);
  const reopened = await createStore({ dataDir });
  assert.equal(reopened.list().length, 8);
});

test('壊れた photos.json は黙って捨てずにエラーにする', async (t) => {
  const dataDir = await tempDir(t);
  const { writeFile } = await import('node:fs/promises');
  await writeFile(path.join(dataDir, 'photos.json'), '{not json', 'utf8');
  await assert.rejects(createStore({ dataDir }), /写真の記録を読めませんでした/);
});
