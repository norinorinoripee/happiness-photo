import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pickTier } from '../public/js/glow.js';
import { createEffects, decorationFor, digitsAt } from '../public/js/effects.js';

const { tiers } = JSON.parse(await readFile(new URL('../config/glow.json', import.meta.url), 'utf8'));
const decorationOf = (score, options) => decorationFor(pickTier(score, tiers).level, options);

// DOM の要素の代わり（使われるものだけ）。文字を書きかえた回数も数える
function fakeElement(text = '') {
  const classes = new Set();
  return {
    children: [],
    writes: 0,
    text,
    classes,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    get textContent() {
      return this.children.length > 0 ? this.children.map((c) => c.textContent).join('') : this.text;
    },
    set textContent(value) {
      this.children = [];
      this.text = value;
      this.writes += 1;
    },
    replaceChildren(...children) {
      this.children = children;
    },
    append(child) {
      this.children.push(child);
      child.parent = this;
    },
    remove() {
      this.parent.children = this.parent.children.filter((c) => c !== this);
    },
    setAttribute() {},
    style: {},
    getContext: () => ({}),
  };
}
const fakeScore = () => fakeElement('--');

// 画面の代わりを用意する。tick(ms) で時間を進めて1回だけ描く。描画の予約が動かない端末は canDraw: false
function fakeBrowser(t, { canDraw = true } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  let lastFrame = 0;
  const frames = new Map();
  t.mock.method(performance, 'now', () => now);
  globalThis.document = { createElement: () => fakeElement() };
  globalThis.requestAnimationFrame = (fn) => {
    lastFrame += 1;
    if (canDraw) frames.set(lastFrame, fn);
    return lastFrame;
  };
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  t.after(() => {
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  return {
    tick(ms) {
      now += ms;
      const due = [...frames.values()];
      frames.clear();
      for (const fn of due) fn();
      t.mock.timers.tick(ms);
    },
  };
}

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

test('FR2: 82点は、数字が2つ回ってから先に一の位の2が止まり、最後に前の8が止まる。4秒以内に決まる', () => {
  const total = 1000;
  const leads = new Set();
  const ones = new Set();
  let onesSetAt = null;
  for (let ms = 0; ms < total; ms += 10) {
    const digits = digitsAt(82, ms, total);
    assert.match(digits.lead, /^[1-9]$/);
    assert.match(digits.ones, /^[0-9]$/);
    leads.add(digits.lead);
    if (!digits.isOnesSet) {
      assert.equal(onesSetAt, null, '止まった一の位は、また回らない');
      ones.add(digits.ones);
    } else {
      onesSetAt ??= ms;
      assert.equal(digits.ones, '2');
    }
  }
  assert.ok(leads.size > 3 && ones.size > 3, '数字が回っている');
  assert.equal(onesSetAt, 550);
  assert.notEqual(digitsAt(82, 550, total).lead, digitsAt(82, 610, total).lead); // 前の数字はまだ回る
  assert.deepEqual(digitsAt(82, total, total), { lead: '8', ones: '2', isOnesSet: true });
  assert.deepEqual(digitsAt(82, 4000), { lead: '8', ones: '2', isOnesSet: true });
});

test('FR2.1: 0点・7点・10点・100点でも、止まった数字をつなげると点数になる', () => {
  for (const score of [0, 7, 10, 95, 100]) {
    const { lead, ones } = digitsAt(score, 1000, 1000);
    assert.equal(lead + ones, String(score));
  }
});

test('FR2, FR2.1: 発表の間は箱に数字、途中の一文を出し、最後は点数だけになる。数字は変わったときだけ書く', async (t) => {
  const browser = fakeBrowser(t);
  for (const score of [82, 7, 0, 100]) {
    const scoreEl = fakeScore();
    const captionEl = fakeElement();
    let revealed = 0;
    const effects = createEffects();
    const finished = effects.reveal({
      scoreEl, captionEl, score, level: 0, countMs: 1000, host: fakeElement(),
      onReveal: () => { revealed += 1; captionEl.textContent = 'きらきら'; },
    });
    const [lead, ones] = scoreEl.children;
    assert.equal(captionEl.textContent, 'なんてん かな？');
    assert.ok(captionEl.classes.has('is-caption'));

    for (let ms = 10; ms < 600; ms += 10) browser.tick(10);
    assert.ok(ones.writes >= 5 && ones.writes <= 11, `一の位を書いた回数 ${ones.writes}`);
    assert.equal(ones.textContent, String(score % 10));
    assert.ok(ones.classes.has('is-set') && !lead.classes.has('is-set'));
    assert.equal(captionEl.textContent, `□${score % 10}てん！ まえの かずは…？`);
    assert.equal(revealed, 0);

    browser.tick(500);
    await finished;
    assert.equal(scoreEl.textContent, String(score));
    assert.ok(scoreEl.classes.has('is-revealed') && !scoreEl.classes.has('is-counting'));
    assert.equal(captionEl.textContent, 'きらきら');
    assert.ok(!captionEl.classes.has('is-caption'));
    assert.equal(revealed, 1);
    effects.stop();
  }
});

test('FR2, FR2.3: 決まった瞬間に、飾りのない段階でも星がはじける。次を撮ると星も飾りも片づく', (t) => {
  fakeBrowser(t, { canDraw: false });
  const effects = createEffects();
  for (const [level, layers] of [[0, 1], [1, 2]]) {
    const host = fakeElement();
    effects.reveal({ scoreEl: fakeScore(), score: 50, level, host });
    assert.equal(host.children.length, 0);
    t.mock.timers.tick(4000);
    assert.equal(host.children.length, layers);
    effects.stop();
    assert.equal(host.children.length, 0);
  }

  // 片づけなくても、星は約0.9秒で消える
  const host = fakeElement();
  effects.reveal({ scoreEl: fakeScore(), score: 50, level: 0, countMs: 100, host });
  t.mock.timers.tick(300);
  assert.equal(host.children.length, 1);
  t.mock.timers.tick(1000);
  assert.equal(host.children.length, 0);
});

test('NFR1: 描画も飾りも使えないとき（Node には DOM がない）でも、点数と光は1回だけ出て、終わりが伝わる', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const scoreEl = fakeScore();
  let revealed = 0;
  await createEffects().reveal({ scoreEl, score: 95, level: 3, onReveal: () => { revealed += 1; } });
  assert.equal(scoreEl.textContent, '95');
  assert.equal(revealed, 1);
  assert.ok(logged.mock.callCount() > 0);
});

test('FR2, FR2.3: 描画が止まっていても4秒以内に点数が出る。途中で止めると、すぐ最後の点数になり、終わりが伝わる', async (t) => {
  fakeBrowser(t, { canDraw: false }); // 一度も描かれない
  const effects = createEffects();
  const scoreEl = fakeScore();
  const revealed = [];
  const reveal = (score) => effects.reveal({
    scoreEl, score, level: 0, host: fakeElement(), onReveal: () => revealed.push(score),
  });

  const first = reveal(30);
  assert.match(scoreEl.textContent, /^\d\d$/); // 回っている2つの数字
  assert.deepEqual(revealed, []);
  t.mock.timers.tick(4000);
  assert.equal(scoreEl.textContent, '30');
  await first;

  const second = reveal(25);
  assert.deepEqual(revealed, [30]);
  effects.stop();
  assert.equal(scoreEl.textContent, '25');
  await second;
  t.mock.timers.tick(4000);
  assert.deepEqual(revealed, [30, 25]);
});

test('NFR3: 「動きを減らす」設定では、数字を回さずにすぐ点数を出し、星も飾りも出さない', (t) => {
  fakeBrowser(t);
  globalThis.matchMedia = () => ({ matches: true });
  t.after(() => { delete globalThis.matchMedia; });
  const scoreEl = fakeScore();
  const host = fakeElement();
  let revealed = 0;
  createEffects().reveal({ scoreEl, score: 95, level: 3, host, onReveal: () => { revealed += 1; } });
  assert.equal(scoreEl.textContent, '95');
  assert.equal(revealed, 1);
  assert.equal(host.children.length, 0);
});
