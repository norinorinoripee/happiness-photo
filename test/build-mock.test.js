import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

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
