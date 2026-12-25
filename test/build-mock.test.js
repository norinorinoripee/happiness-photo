import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import vm from 'node:vm';

const SCRIPT = fileURLToPath(new URL('../scripts/build-mock.js', import.meta.url));

test('お試しページに、画面の JS が読む部品がすべて入る', async (t) => {
  const out = await mkdtemp(path.join(os.tmpdir(), 'build-mock-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  await promisify(execFile)(process.execPath, [SCRIPT, out]);

  const jsDir = path.join(out, 'static', 'js');
  const imports = {};
  for (const file of await readdir(jsDir)) {
    const source = await readFile(path.join(jsDir, file), 'utf8');
    imports[file] = [...source.matchAll(/\bfrom\s+['"](\.[^'"]+)['"]/g)].map((m) => m[1]);
    for (const target of imports[file]) {
      await assert.doesNotReject(access(path.join(jsDir, target)), `${file} が読む ${target} がない`);
    }
  }
  assert.ok(imports['team.js'].includes('./effects.js'));
  assert.ok(imports['board.js'].includes('./effects.js'));
  assert.ok(imports['board.js'].includes('./board-feed.js'));

  assert.ok(imports['team.js'].includes('./topics.js'));
  assert.ok(imports['team.js'].includes('./history.js'));
  for (const file of ['team.js', 'board.js', 'history.js']) assert.ok(imports[file].includes('./comments.js'), file);

  // 写真はサーバーではなく、ブラウザの中の記録から出す（中央端末と履歴）
  for (const file of ['board.js', 'team.js']) {
    const source = await readFile(path.join(jsDir, file), 'utf8');
    assert.ok(source.includes('return photo.image;'), file);
    assert.ok(!source.includes('/photos/${photo.id}.jpg'), file);
  }

  // お題は config/topics.json と同じものが入る
  const topics = JSON.parse(await readFile(new URL('../config/topics.json', import.meta.url), 'utf8'));
  const config = await readFile(path.join(out, 'mock-config.js'), 'utf8');
  assert.ok(config.includes(`"topics":${JSON.stringify(topics)}`));
});

// お試しページの API を、ブラウザの代わりの小さな IndexedDB で動かす
async function loadMockApi(records) {
  const store = new Map(records.map((r) => [r.id, r]));
  const objectStore = {
    get: (id) => ({ result: structuredClone(store.get(id)) }),
    getAll: () => ({ result: [...store.values()] }),
    put: (record) => { store.set(record.id, structuredClone(record)); return { result: record.id }; },
  };
  const later = (target, name) => { setImmediate(() => target[name]()); return target; };
  const db = { transaction: () => later({ objectStore: () => objectStore }, 'oncomplete') };
  const window = { __MOCK_CONFIG__: { teams: [], tiers: [], topics: [], qr: {} }, fetch: () => assert.fail('外に通信した') };
  vm.runInNewContext(await readFile(new URL('../mock/mock-api.js', import.meta.url), 'utf8'), {
    window,
    indexedDB: { open: () => later({ result: db }, 'onsuccess') },
    location: { href: 'https://example.test/team.html', origin: 'https://example.test' },
    setTimeout: (fn) => setImmediate(fn), // 待ち時間は飛ばす
    URL, URLSearchParams, Response,
  });
  return async (path, init) => (await window.fetch(`./api/e/mock/${path}`, init)).json();
}

test('お試しページでは、AI を呼ばずに見本のひとことが出る。2回目も同じで、一覧にも残る', async () => {
  const api = await loadMockApi([
    { id: 1, team: 1, score: 80, topic: 'ばんざい！', image: 'data:,' },
    { id: 2, team: 1, score: 80, topic: 'ばんざい！', image: 'data:,' },
    { id: 3, team: 1, score: 80, image: 'data:,' },
  ]);
  assert.equal((await api('config')).comments, true);
  const ask = async (id) => (await api(`photos/${id}/comment`, { method: 'POST' })).photo;

  const first = await ask(1);
  assert.ok(first.comment && [...first.comment].length <= 60);
  assert.equal(first.topicClear, true);
  assert.deepEqual(await ask(1), first);
  const second = await ask(2);
  assert.notEqual(second.comment, first.comment);
  assert.ok(!('topicClear' in second)); // 1つおき
  assert.ok(!('topicClear' in await ask(3))); // お題なし
  assert.equal((await api('photos?after=0')).photos[0].comment, first.comment);
  assert.ok((await api('photos/9/comment', { method: 'POST' })).error);
});
