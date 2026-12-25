import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBoardFeed, showMsFor } from '../public/js/board-feed.js';

const photo = (id) => ({ id, team: 1, score: 50 });
const settle = () => new Promise((resolve) => setImmediate(resolve));

// 呼ばれた順を記録する
function recorder({ show, add } = {}) {
  const log = [];
  const feed = createBoardFeed({
    show: async (p, ms) => {
      log.push(`show ${p.id} ${ms}`);
      if (show) await show(p);
    },
    add: (p) => {
      log.push(`add ${p.id}`);
      if (add) add(p);
    },
  });
  return { log, feed };
}

test('FR2.1: 待っている枚数が多いほど、1枚を出す時間が短い', () => {
  const cases = [[0, 6500], [1, 5000], [2, 5000], [3, 3000], [9, 3000], [10, 1500], [50, 1500]];
  for (const [waiting, ms] of cases) assert.equal(showMsFor(waiting), ms, `waiting=${waiting}`);
  assert.ok(showMsFor(0) <= 8000); // FR2.2: 1枚だけなら、大きく出てから8秒以内に一覧へ
});

test('FR2.2: 最初に受け取った写真は、大きく出さずに番号の順で一覧に足す', async () => {
  const { log, feed } = recorder();
  feed.receive([photo(3), photo(1), photo(2)]);
  await settle();
  assert.deepEqual(log, ['add 1', 'add 2', 'add 3']);
});

test('FR2, FR2.1: あとから4枚が同時に届くと、1枚ずつ順に大きく出してから一覧に足す', async () => {
  const { log, feed } = recorder();
  feed.receive([]);
  feed.receive([photo(4), photo(2), photo(1), photo(3)]);
  await settle();
  assert.deepEqual(log, [
    'show 1 3000', 'add 1', 'show 2 5000', 'add 2', 'show 3 5000', 'add 3', 'show 4 6500', 'add 4',
  ]);
});

test('FR2.1: 出している間に届いた写真は、前の写真が終わるまで待つ', async () => {
  const finish = [];
  const { log, feed } = recorder({ show: () => new Promise((resolve) => finish.push(resolve)) });
  feed.receive([]);
  feed.receive([photo(1)]);
  feed.receive([photo(2)]); // 1枚目を待たずにすぐ戻る
  await settle();
  assert.deepEqual(log, ['show 1 6500']);
  finish[0]();
  await settle();
  assert.deepEqual(log, ['show 1 6500', 'add 1', 'show 2 6500']);
  finish[1]();
  await settle();
  assert.equal(log.at(-1), 'add 2');
});

test('NFR1: 大きく出す処理や一覧に足す処理が失敗しても、残りの写真は続く', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const { log, feed } = recorder({
    show: (p) => { if (p.id === 1) throw new Error('出せない'); },
    add: (p) => { if (p.id === 2) throw new Error('足せない'); },
  });
  feed.receive([]);
  feed.receive([photo(1), photo(2), photo(3)]);
  await settle();
  assert.deepEqual(log.filter((x) => x.startsWith('add')), ['add 1', 'add 2', 'add 3']);
  assert.equal(logged.mock.callCount(), 2);
});
