import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = 'test-key-0123456789abcdef';
const page = await readFile(path.join(ROOT, 'public', 'howto.html'), 'utf8');

test('FR1: 説明ページは鍵なしで開け、ほかのページは今までどおり鍵が要る。ページに鍵は出ない', async (t) => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'happiness-howto-'));
  const app = await createApp({ eventKey: KEY, dataDir });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dataDir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  const res = await fetch(`${base}/asobikata`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const html = await res.text();
  assert.match(html, /あそびかた/);
  assert.ok(!html.includes(KEY));
  assert.equal((await fetch(`${base}/e/wrong-key/qr`)).status, 404);
});

test('FR2: 光り方の名前と点数の範囲が、本物の設定（glow.json）と同じ', async () => {
  const { tiers } = JSON.parse(await readFile(path.join(ROOT, 'config', 'glow.json'), 'utf8'));
  tiers.forEach((tier, i) => {
    const next = tiers[i + 1];
    const range = next ? `${tier.min}〜${next.min - 1}てん` : `${tier.min}てんから`;
    assert.ok(page.includes(`${tier.label}<small>${range}`), `${tier.label} ${range}`);
  });
});

test('FR2: 説明に出るボタンの名前が、撮影ページと同じ', async () => {
  const team = await readFile(path.join(ROOT, 'public', 'team.html'), 'utf8');
  for (const label of ['📷 しゃしんを とる', 'もういちど おくる']) {
    assert.ok(team.includes(label), `team.html: ${label}`);
    assert.ok(page.includes(label), `howto.html: ${label}`);
  }
});

test('NFR1: 外の部品も JS も読み込まない', () => {
  assert.doesNotMatch(page, /<script|https?:\/\/|url\(/i);
});
