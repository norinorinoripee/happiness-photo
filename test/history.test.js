import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistoryList, createLoadQueue } from '../public/js/history.js';

const photo = (id, team = 1) => ({ id, team, score: 50 });
const range = (n) => Array.from({ length: n }, (_, i) => photo(i + 1));
const idsOf = (list) => list.visible().map((p) => p.id);
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('FR3: 自分のチームの写真だけが、新しい順に並ぶ。同じ写真は1枚にまとまる', () => {
  const list = createHistoryList(1);
  list.merge([photo(1), photo(2, 2), photo(5), photo(3), photo(4, 3)]);
  list.merge([photo(3), photo(5), photo(6)]);
  assert.deepEqual(idsOf(list), [6, 5, 3, 1]);
  list.add(photo(7, 2));
  assert.deepEqual(idsOf(list), [6, 5, 3, 1]);
});

test('FR3.1: 20枚あるとき、はじめは6枚。「もっと みる」で6枚ずつ増え、全部出たら続きはない', () => {
  const list = createHistoryList(1);
  list.merge(range(20));
  assert.deepEqual(idsOf(list), [20, 19, 18, 17, 16, 15]);
  const counts = [];
  while (list.hasMore()) {
    list.showMore();
    counts.push(idsOf(list).length);
  }
  assert.deepEqual(counts, [12, 18, 20]);
});

test('FR3.2: 撮った写真は先頭に入り、出ている写真を押し出さない。あとから一覧を読んでも手元の画像を使う', () => {
  const list = createHistoryList(1);
  list.merge(range(20));
  list.add({ ...photo(21), localImage: 'data:image/jpeg;base64,AAAA' });
  assert.deepEqual(idsOf(list), [21, 20, 19, 18, 17, 16, 15]);
  list.merge([...range(20), photo(21)]);
  assert.equal(idsOf(list).length, 7);
  assert.equal(list.get(21).localImage, 'data:image/jpeg;base64,AAAA');
});

test('ひとこと FR1.2: あとから足しても、手元の画像と枚数は変わらない。知らない番号と、できなかったときは何も足さない', () => {
  const list = createHistoryList(1);
  list.merge(range(7));
  list.add({ ...photo(8), localImage: 'data:,' });
  const before = idsOf(list);
  list.update({ ...photo(8), comment: 'きまったー！', topicClear: true });
  assert.deepEqual(list.get(8), { ...photo(8), localImage: 'data:,', comment: 'きまったー！', topicClear: true });
  assert.deepEqual(idsOf(list), before);

  list.update({ id: 99, comment: 'だれ？' });
  list.update(photo(7)); // ひとことができなかった記録
  assert.equal(list.get(99), undefined);
  assert.deepEqual(list.get(7), photo(7));

  // 開き直したときは、サーバーの記録から出る
  list.merge([{ ...photo(7), comment: 'いいかおー！' }]);
  assert.equal(list.get(7).comment, 'いいかおー！');
});

test('FR3.1: 画像を同時に読むのは1枚まで。足した順に読む', async () => {
  const finish = [];
  const started = [];
  const queue = createLoadQueue({
    load: (id) => {
      started.push(id);
      return new Promise((resolve) => finish.push(resolve));
    },
    onFail: () => assert.fail('失敗していない'),
  });
  for (const id of [3, 2, 1]) queue.push(id);
  await settle();
  assert.deepEqual(started, [3]);
  finish[0]();
  await settle();
  assert.deepEqual(started, [3, 2]);
  finish[1]();
  await settle();
  assert.deepEqual(started, [3, 2, 1]);
  finish[2]();
  await settle();
  queue.push(4); // 空になったあとでも、また動く
  await settle();
  assert.deepEqual(started, [3, 2, 1, 4]);
});

test('NFR1: 読めない画像は1.5秒あけて2回までやり直し、だめなら知らせて次へ進む', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const log = [];
  let failures = 0;
  const queue = createLoadQueue({
    load: async (id) => {
      log.push(`load ${id}`);
      if (id === 1) throw new Error('読めない');
      if (id === 2 && failures++ === 0) throw new Error('1回だけ読めない');
    },
    onFail: (id) => {
      log.push(`fail ${id}`);
      throw new Error('知らせるのも失敗');
    },
    wait: async (ms) => { log.push(`wait ${ms}`); },
  });
  for (const id of [1, 2, 3]) queue.push(id);
  await settle();
  assert.deepEqual(log, [
    'load 1', 'wait 1500', 'load 1', 'wait 1500', 'load 1', 'fail 1',
    'load 2', 'wait 1500', 'load 2',
    'load 3',
  ]);
  assert.equal(logged.mock.callCount(), 2);
});
