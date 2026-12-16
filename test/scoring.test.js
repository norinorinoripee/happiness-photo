import { test } from 'node:test';
import assert from 'node:assert/strict';
import { happinessScore } from '../public/js/scoring.js';

test('FR2: 笑顔（happy 0.95）の顔は、無表情（happy 0.05）の顔より高い点数になる', () => {
  const smile = happinessScore([{ happy: 0.95 }]);
  const neutral = happinessScore([{ happy: 0.05 }]);
  assert.equal(smile, 95);
  assert.equal(neutral, 5);
  assert.ok(smile > neutral);
});

test('FR2.1: 顔が0人なら null（判定できない）を返す', () => {
  assert.equal(happinessScore([]), null);
  assert.equal(happinessScore(undefined), null);
});

test('FR2.2: 何人も写っているときは、いちばん高い人の点数になる', () => {
  const group = happinessScore([{ happy: 0.05 }, { happy: 0.9 }, { happy: 0.4 }]);
  const alone = happinessScore([{ happy: 0.9 }]);
  assert.equal(group, 90);
  assert.equal(group, alone);
});

test('FR2: 点数は 0〜100 の整数に収まる（範囲外や数でない値でも壊れない）', () => {
  for (const faces of [[{ happy: 1.7 }], [{ happy: -0.3 }], [{ happy: NaN }], [{}], ['abc'], [0.333]]) {
    const s = happinessScore(faces);
    assert.ok(Number.isInteger(s), `整数ではない: ${s}`);
    assert.ok(s >= 0 && s <= 100, `範囲外: ${s}`);
  }
  assert.equal(happinessScore([{ happy: 1.7 }]), 100);
  assert.equal(happinessScore([{ happy: -0.3 }]), 0);
});
