import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pickTier } from '../public/js/glow.js';
import { countUpValue, createEffects, decorationFor } from '../public/js/effects.js';

const { tiers } = JSON.parse(await readFile(new URL('../config/glow.json', import.meta.url), 'utf8'));
const decorationOf = (score, options) => decorationFor(pickTier(score, tiers).level, options);

// 点数を出す場所の代わり（classList は使われるものだけ）
const fakeScore = () => ({ textContent: '--', classList: { add() {}, remove() {} } });

test('FR1.1, FR1.2: 点数ごとの飾り（39点はなし、55点と80点はハート、90点から花火）', () => {
  assert.equal(decorationOf(39).kind, 'none');
  assert.equal(decorationOf(55).kind, 'hearts');
  assert.equal(decorationOf(80).kind, 'hearts');
  assert.ok(decorationOf(80).count > decorationOf(55).count);
  assert.equal(decorationOf(89).kind, 'hearts');
  assert.equal(decorationOf(90).kind, 'fireworks');
});

test('NFR2, NFR3: 飾りは5秒以内。「動きを減らす」設定ではどの段階でも飾りなし', () => {
  for (const score of [55, 80, 95]) {
    const { durationMs } = decorationOf(score);
    assert.ok(durationMs > 0 && durationMs <= 5000, `score=${score} ${durationMs}ms`);
    assert.equal(decorationOf(score, { reduced: true }).kind, 'none');
  }
  assert.equal(decorationFor(undefined).kind, 'none');
});

test('FR1: 数え上げは0から始まり、減らずに増え、2秒以内に点数ちょうどで止まる', () => {
  assert.equal(countUpValue(83, 0), 0);
  let before = 0;
  for (let ms = 0; ms <= 2000; ms += 50) {
    const value = countUpValue(83, ms);
    assert.ok(Number.isInteger(value) && value >= before && value <= 83, `${ms}ms: ${value}`);
    before = value;
  }
  assert.ok(countUpValue(83, 300) < 83);
  assert.equal(countUpValue(83, 2000), 83);
  assert.equal(countUpValue(83, 700, 700), 83);
});

test('NFR1: 描画も飾りも使えないとき（Node には DOM がない）でも、点数と光は1回だけ出る', (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const scoreEl = fakeScore();
  let revealed = 0;
  createEffects().reveal({ scoreEl, score: 95, level: 3, onReveal: () => { revealed += 1; } });
  assert.equal(scoreEl.textContent, '95');
  assert.equal(revealed, 1);
  assert.ok(logged.mock.callCount() > 0);
});

test('FR1, FR1.4: 描画が止まっていても2秒以内に点数が出る。途中で止めると、すぐ最後の点数になる', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.requestAnimationFrame = () => 1; // 一度も描かれない
  globalThis.cancelAnimationFrame = () => {};
  t.after(() => {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  const effects = createEffects();
  const scoreEl = fakeScore();
  const revealed = [];
  const reveal = (score) => effects.reveal({ scoreEl, score, level: 0, host: {}, onReveal: () => revealed.push(score) });

  reveal(30);
  assert.equal(scoreEl.textContent, '0');
  assert.deepEqual(revealed, []);
  t.mock.timers.tick(2000);
  assert.equal(scoreEl.textContent, '30');

  reveal(25);
  effects.stop();
  assert.equal(scoreEl.textContent, '25');
  t.mock.timers.tick(2000);
  assert.deepEqual(revealed, [30, 25]);
});

test('NFR3: 「動きを減らす」設定では、数え上げずにすぐ点数を出す', (t) => {
  globalThis.matchMedia = () => ({ matches: true });
  t.after(() => { delete globalThis.matchMedia; });
  const scoreEl = fakeScore();
  let revealed = 0;
  createEffects().reveal({ scoreEl, score: 95, level: 3, host: {}, onReveal: () => { revealed += 1; } });
  assert.equal(scoreEl.textContent, '95');
  assert.equal(revealed, 1);
});
