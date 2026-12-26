import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bigShowExtraMs, commentElements, commentParts, createCommentWaiter } from '../public/js/comments.js';

test('FR1, FR2, FR2.1: ひとことには目印を付け、クリアは真のときだけ出す。できていないことは何も出さない', () => {
  assert.deepEqual(commentParts({ comment: 'きまったー！', topicClear: true }), { text: '🎤 きまったー！', clear: '⭐ おだい クリア！' });
  assert.deepEqual(commentParts({ comment: 'きまったー！', topic: 'ばんざい！' }), { text: '🎤 きまったー！', clear: '' });
  for (const photo of [undefined, null, {}, { comment: '' }, { comment: 5, topicClear: 'true' }]) {
    assert.deepEqual(commentParts(photo), { text: '', clear: '' });
  }
});

test('NFR5: <b> を含むひとことは、そのままの文字で入れる。出すものがなければ要素を作らない', (t) => {
  // textContent と className のほかに書くとエラーになる、要素の代わり
  globalThis.document = { createElement: (tag) => Object.seal({ tag, className: '', textContent: '' }) };
  t.after(() => { delete globalThis.document; });
  assert.deepEqual(commentElements('span', 'board', { comment: '<b>すごい</b>', topicClear: true }), [
    { tag: 'span', className: 'board-clear', textContent: '⭐ おだい クリア！' },
    { tag: 'span', className: 'board-comment', textContent: '🎤 <b>すごい</b>' },
  ]);
  assert.deepEqual(commentElements('span', 'board', { topic: 'ばんざい！' }), []);
});

test('FR1.2: 待っている写真があると、その写真が返ってくる番号から問い合わせる。届いたら元に戻る', () => {
  const waiter = createCommentWaiter({ now: () => 0 });
  assert.equal(waiter.after(4), 4);
  for (const id of [6, 5, 7]) waiter.add(id);
  assert.equal(waiter.after(7), 4);
  waiter.done(5);
  assert.equal(waiter.after(7), 5);
  waiter.done(6);
  waiter.done(7);
  assert.equal(waiter.after(7), 7);
  waiter.add(5); // もう届いた写真は、待ち直さない
  assert.equal(waiter.after(7), 7);
});

test('NFR1: ひとことが来ない写真は、60秒をすぎたら待つのをやめる', () => {
  let clock = 0;
  const waiter = createCommentWaiter({ now: () => clock });
  waiter.add(1);
  clock = 30000;
  waiter.add(2);
  clock = 60000;
  assert.equal(waiter.after(2), 0);
  clock = 60001;
  assert.equal(waiter.after(2), 1);
  waiter.add(1);
  assert.equal(waiter.after(2), 1);
  clock = 90001;
  assert.equal(waiter.after(2), 2);
});

test('FR1.2: 大きく出している途中で届いたら3秒読めるように延ばす。全部で8秒まで。待っている写真があれば延ばさない', () => {
  const extra = (ms, shownAtMs) => bigShowExtraMs({ ms, shownAtMs, leaveMs: 300 });
  assert.equal(extra(6500, 2600), 0); // もう3秒以上ある
  assert.equal(extra(6500, 4000), 800);
  assert.equal(extra(6500, 6000), 1500);
  for (const ms of [5000, 3000, 1500]) assert.equal(extra(ms, ms - 500), 0, `ms=${ms}`);
});
