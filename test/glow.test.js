import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pickTier } from '../public/js/glow.js';

const tiers = JSON.parse(
  await readFile(new URL('../config/glow.json', import.meta.url), 'utf8'),
).tiers;

test('FR3: 点数に合う段階が選ばれる（境目の点数も含む）', () => {
  const cases = [
    [0, 0], [39, 0], [40, 1], [69, 1], [70, 2], [89, 2], [90, 3], [100, 3],
  ];
  for (const [score, level] of cases) {
    assert.equal(pickTier(score, tiers).level, level, `score=${score}`);
  }
});

test('FR1.3: 0点と39点は「ほんのり」で、透明でも灰色でもない色で光る', () => {
  for (const score of [0, 39]) {
    const tier = pickTier(score, tiers);
    assert.equal(tier.label, 'ほんのり');
    assert.equal(tier.color, '#ffc9a3');
  }
});

test('FR3.1, FR4.1: 段階の一覧を変えると、選ばれる段階が変わる（並び順がばらばらでも正しく選ぶ）', () => {
  const changed = [
    { min: 80, label: 'すごい', color: '#f00', level: 2 },
    { min: 0, label: 'ふつう', color: '#ccc', level: 0 },
    { min: 50, label: 'いいね', color: '#ff0', level: 1 },
  ];
  assert.equal(pickTier(75, tiers).level, 2);
  assert.equal(pickTier(75, changed).label, 'いいね');
  assert.equal(pickTier(80, changed).label, 'すごい');
  assert.equal(pickTier(10, changed).label, 'ふつう');
});

test('当てはまる段階がない・入力がおかしいときは null を返す', () => {
  assert.equal(pickTier(10, [{ min: 50, level: 1 }]), null);
  assert.equal(pickTier('abc', tiers), null);
  assert.equal(pickTier(50, null), null);
});
