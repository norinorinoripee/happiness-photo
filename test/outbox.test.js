import test from 'node:test';
import assert from 'node:assert/strict';
import { createOutbox } from '../public/js/outbox.js';

// 送信の結果を1枚ずつ決められる列を作る。results は 写真の名前 → 投げる例外
function setUp() {
  const failures = new Map();
  const tried = [];
  const sent = [];
  const errors = [];
  const outbox = createOutbox(async (shot) => {
    tried.push(shot);
    if (failures.has(shot)) throw failures.get(shot);
    return `${shot} の返事`;
  });
  const flush = () => outbox.flush({
    onSent: (shot, result) => sent.push([shot, result]),
    onError: (err) => errors.push(err.message),
  });
  return { failures, tried, sent, errors, outbox, flush };
}

test('FR2: 送れなかった写真は、次の写真を足しても残り、次に送るときに一緒に送られる', async () => {
  const { failures, sent, errors, outbox, flush } = setUp();
  failures.set('A', new TypeError('通信できない'));
  outbox.add('A');
  assert.equal(await flush(), 1);
  assert.deepEqual(errors, ['通信できない']);

  failures.clear();
  outbox.add('B');
  assert.equal(outbox.size, 2);
  assert.equal(await flush(), 0);
  assert.deepEqual(sent, [['B', 'B の返事'], ['A', 'A の返事']]);
  assert.equal(await flush(), 0);
  assert.equal(sent.length, 2, '送れた写真は、もう一度送らない');
});

test('FR2: 1枚だけサーバーに断られても、ほかの写真は送り、断られた写真だけを残す', async () => {
  const { failures, sent, outbox, flush } = setUp();
  failures.set('B', new Error('HTTP 500'));
  for (const shot of ['A', 'B', 'C']) outbox.add(shot);
  assert.equal(await flush(), 1);
  assert.deepEqual(sent.map(([shot]) => shot), ['C', 'A']);
  assert.equal(outbox.size, 1);
});

test('FR2: 通信そのものができないときは、残りを試さずに全部残す', async () => {
  const { failures, tried, outbox, flush } = setUp();
  for (const shot of ['A', 'B', 'C']) {
    failures.set(shot, new TypeError('通信できない'));
    outbox.add(shot);
  }
  assert.equal(await flush(), 3);
  assert.deepEqual(tried, ['C']);
});

test('セッション FR4.1, FR4.2, FR5: 閉じている（409）・URL が使えない（404）ときは残りを試さずに全部残し、また開いたら全部送る', async () => {
  for (const status of [409, 404]) {
    const { failures, tried, sent, outbox, flush } = setUp();
    for (const shot of ['A', 'B', 'C']) {
      failures.set(shot, Object.assign(new Error('断られた'), { status }));
      outbox.add(shot);
    }
    assert.equal(await flush(), 3);
    assert.deepEqual(tried, ['C'], `${status}`);

    failures.clear();
    assert.equal(await flush(), 0);
    assert.deepEqual(sent.map(([shot]) => shot), ['C', 'B', 'A']);
  }
});
