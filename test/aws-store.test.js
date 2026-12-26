import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { PutCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { createAwsStore, MAX_ATTEMPTS } from '../server/aws-store.js';
import { SessionClosedError } from '../server/sessions.js';
import { FIRST_SESSION, createMockS3, createMockDynamo, awsError, seedSession } from './helpers/aws-mocks.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
const BUCKET = 'photos-bucket';
const TABLE = 'photos-table';

const conflict = () => awsError('TransactionCanceledException', 'Transaction cancelled', {
  CancellationReasons: [{ Code: 'ConditionalCheckFailed' }, { Code: 'None' }],
});

// store はセッション1の写真の置き場、sessions は置き場全体。
// seed: false なら、セッション1を先に入れない（まだ何もない表）
function setup({ s3 = createMockS3(), ddb = createMockDynamo(), seed = true } = {}) {
  const sleeps = [];
  const logs = [];
  let n = 0;
  if (seed) seedSession(ddb);
  const sessions = createAwsStore({
    s3,
    ddb,
    bucket: BUCKET,
    table: TABLE,
    randomId: () => `uuid-${++n}-${Math.random().toString(16).slice(2, 8)}`,
    sleep: async (ms) => { sleeps.push(ms); await new Promise((r) => setImmediate(r)); },
    logger: { error: (...args) => logs.push(args.join(' ')) },
  });
  return { store: sessions.photosOf(1), sessions, s3, ddb, sleeps, logs };
}

const photoItems = (ddb) => [...ddb.items.values()].filter((it) => it.pk === 'photo');

test('FR2: 1枚を受け付けると、画像は S3 の photos/ に、記録と番号は DynamoDB に残る', async () => {
  const { store, s3, ddb } = setup();
  const record = await store.add({ team: 2, score: 87, image: JPEG });

  assert.equal(record.id, 1);
  assert.equal(record.team, 2);
  assert.equal(record.score, 87);
  assert.match(record.file, /^photos\/uuid-1-[0-9a-f]+\.jpg$/);
  assert.ok(!Number.isNaN(Date.parse(record.createdAt)));
  assert.deepEqual(s3.objects.get(`${BUCKET}/${record.file}`), JPEG);
  assert.deepEqual(ddb.items.get('counter#0'), { pk: 'counter', sk: 0, n: 1 });
  assert.deepEqual(ddb.items.get('photo#1'), {
    pk: 'photo', sk: 1, team: 2, score: 87, file: record.file, createdAt: record.createdAt,
  });
  // 数え上げは強い整合で読む
  assert.ok(ddb.calls.filter((c) => c.input.Key?.pk === 'counter').every((c) => c.input.ConsistentRead === true));
});

test('FR1.3: お題は DynamoDB の記録に残り、一覧と取得で返る。お題のない記録には topic の項目がない', async () => {
  const { store, ddb } = setup();
  const saved = await store.add({ team: 1, score: 82, image: JPEG, topic: 'みんなで へんがお！' });
  await store.add({ team: 1, score: 50, image: JPEG });

  assert.equal(ddb.items.get('photo#1').topic, 'みんなで へんがお！');
  assert.deepEqual(await store.get(1), saved);
  const [withTopic, without] = await store.list();
  assert.equal(withTopic.topic, 'みんなで へんがお！');
  assert.ok(!('topic' in without));
  assert.ok(!('topic' in ddb.items.get('photo#2')));
});

test('FR2.1: 番号は 1 から順に付く', async () => {
  const { store } = setup();
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push((await store.add({ team: 1, score: i, image: JPEG })).id);
  assert.deepEqual(ids, [1, 2, 3]);
});

test('FR4, NFR2.5: after を付けると、それより新しい記録だけが番号の小さい順に返る', async () => {
  const { store, ddb } = setup();
  for (let i = 0; i < 3; i++) await store.add({ team: i + 1, score: i * 10, image: JPEG });
  assert.deepEqual((await store.list({ after: 1 })).map((r) => r.id), [2, 3]);
  assert.deepEqual(await store.list({ after: 3 }), []);
  assert.deepEqual((await store.list()).map((r) => r.id), [1, 2, 3]);
  const query = ddb.calls.find((c) => c.input.KeyConditionExpression);
  assert.equal(query.input.ConsistentRead, true);
  assert.equal(query.input.ScanIndexForward, true);
});

test('get は番号で記録を返し、readImage は S3 から元の画像を読む。ないものや場所の正しくない記録は返さない', async () => {
  const { store } = setup();
  const saved = await store.add({ team: 3, score: 64, image: JPEG });
  const record = await store.get(saved.id);
  assert.deepEqual(record, saved);
  assert.deepEqual(await store.readImage(record), JPEG);

  assert.equal(await store.get(99), null);
  assert.equal(await store.get(0), null);
  assert.equal(await store.get(1.5), null);
  await assert.rejects(store.readImage({ id: 1, file: 'other/x.jpg' }), /画像の場所が正しくありません/);
  await assert.rejects(store.readImage({ id: 1, file: 'photos/../x.jpg' }), /画像の場所が正しくありません/);
  await assert.rejects(store.readImage({ id: 1, file: 'photos/none.jpg' }), { name: 'NoSuchKey' });
});

test('NFR3.6: 2つの置き場（別の Lambda のつもり）が同じ S3 と DynamoDB を共有して4枚を同時に送っても、4枚とも残り番号が重ならない', async () => {
  const s3 = createMockS3();
  const ddb = createMockDynamo();
  const a = setup({ s3, ddb });
  const b = setup({ s3, ddb });

  const results = await Promise.all([
    a.store.add({ team: 1, score: 10, image: JPEG }),
    b.store.add({ team: 2, score: 20, image: JPEG }),
    a.store.add({ team: 3, score: 30, image: JPEG }),
    b.store.add({ team: 4, score: 40, image: JPEG }),
  ]);

  assert.deepEqual(results.map((r) => r.id).sort(), [1, 2, 3, 4]);
  assert.equal(photoItems(ddb).length, 4);
  assert.equal(ddb.items.get('counter#0').n, 4);
  assert.equal(new Set(results.map((r) => r.file)).size, 4);
  for (const r of results) assert.ok(s3.objects.has(`${BUCKET}/${r.file}`));
  // 取り合いが起きて、やり直しが使われている
  assert.ok(a.sleeps.length + b.sleeps.length > 0);

  // 片方で書いたものが、もう片方の一覧に出る
  const fromA = await a.store.list({ after: 0 });
  const fromB = await b.store.list({ after: 0 });
  assert.deepEqual(fromA.map((r) => r.id), [1, 2, 3, 4]);
  assert.deepEqual(fromB, fromA);
  assert.deepEqual(fromB.map((r) => r.team).sort(), [1, 2, 3, 4]);
});

test('NFR3.6: 番号の取り合いに負けたら、少し待って読み直し、成功する', async () => {
  const { store, ddb, sleeps } = setup();
  ddb.failNext(2, conflict, TransactWriteCommand);
  const record = await store.add({ team: 1, score: 50, image: JPEG });
  assert.equal(record.id, 1);
  assert.equal(sleeps.length, 2);
  for (const ms of sleeps) assert.ok(ms >= 10 && ms <= 50, `待ち時間 ${ms}`);
  assert.equal(ddb.calls.filter((c) => c instanceof TransactWriteCommand).length, 3);
});

test(`NFR3.11: ${MAX_ATTEMPTS} 回とも取り合いに負けたら、画像を消してエラーにする（後片付けに失敗してもログに書いて元のエラーを返す）`, async () => {
  const { store, s3, ddb, logs } = setup();
  ddb.failNext(MAX_ATTEMPTS, conflict, TransactWriteCommand);
  await assert.rejects(store.add({ team: 1, score: 50, image: JPEG }), /番号を決められませんでした/);
  assert.equal(s3.objects.size, 0);
  assert.equal(photoItems(ddb).length, 0);
  assert.equal(ddb.calls.filter((c) => c instanceof TransactWriteCommand).length, MAX_ATTEMPTS);
  const deletes = s3.calls.filter((c) => c instanceof DeleteObjectCommand);
  assert.equal(deletes.length, 1);

  // 後片付けの削除が失敗しても、元のエラーを返し、ログに残す
  ddb.failNext(MAX_ATTEMPTS, conflict, TransactWriteCommand);
  s3.failNext(1, () => awsError('ServiceUnavailable', 'down'), DeleteObjectCommand);
  await assert.rejects(store.add({ team: 1, score: 50, image: JPEG }), /番号を決められませんでした/);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /画像の後片付けに失敗/);
});

test('DynamoDB が条件以外の理由で失敗したら、やり直さずに画像を消してエラーにする', async () => {
  const { store, s3, ddb, sleeps } = setup();
  ddb.failNext(1, () => awsError('ProvisionedThroughputExceededException', 'slow down'), TransactWriteCommand);
  await assert.rejects(store.add({ team: 1, score: 50, image: JPEG }), { name: 'ProvisionedThroughputExceededException' });
  assert.equal(s3.objects.size, 0);
  assert.equal(sleeps.length, 0);
  assert.equal(ddb.calls.filter((c) => c instanceof TransactWriteCommand).length, 1);

  // 入力が正しくなければ、S3 にも書かない
  await assert.rejects(store.add({ team: 1, score: 50, image: 'not-a-buffer' }), /Buffer/);
  await assert.rejects(store.add({ team: '1', score: 50, image: JPEG }), /整数/);
  assert.equal(s3.calls.filter((c) => c.constructor.name === 'PutObjectCommand').length, 1);
});

test('FR1.2, FR1.3: 2つの置き場が同時に頼んでも、ひとことを頼めるのは1つだけ。ひとことは一覧と取得に出て、頼んだ印は出ない', async () => {
  const s3 = createMockS3();
  const ddb = createMockDynamo();
  const a = setup({ s3, ddb }).store;
  const b = setup({ s3, ddb }).store;
  const saved = await a.add({ team: 1, score: 82, image: JPEG, topic: 'ばんざい！' });
  const other = await a.add({ team: 2, score: 50, image: JPEG });

  assert.deepEqual((await Promise.all([a.claimComment(1), b.claimComment(1), a.claimComment(1)])).sort(), [false, false, true]);
  assert.ok(ddb.items.get('photo#1').commentRequestedAt);
  assert.deepEqual(await a.get(1), saved);

  const updated = await a.setComment(1, { comment: 'きまったー！', topicClear: true });
  assert.deepEqual(updated, { ...saved, comment: 'きまったー！', topicClear: true });
  await a.setComment(2, { comment: 'いいかおー！', topicClear: false });
  assert.deepEqual(await b.list(), [updated, { ...other, comment: 'いいかおー！' }]);
  assert.ok(!('topicClear' in ddb.items.get('photo#2')));
});

test('ひとこと: 記録がなければ頼めず、足すとエラーになる（記録を作らない）。条件以外の失敗は投げる', async () => {
  const { store, ddb } = setup({ seed: false });
  assert.equal(await store.claimComment(9), false);
  await assert.rejects(store.setComment(9, { comment: 'x' }), { name: 'ConditionalCheckFailedException' });
  assert.equal(ddb.items.size, 0);

  ddb.failNext(1, () => awsError('ThrottlingException', 'slow down'));
  await assert.rejects(store.claimComment(9), { name: 'ThrottlingException' });
});

test('NFR2.5: 一覧の問い合わせがページに分かれても、続きを読んで全部返す', async () => {
  const ddb = createMockDynamo({ pageSize: 2 });
  const { store } = setup({ ddb });
  for (let i = 0; i < 5; i++) await store.add({ team: 1, score: i, image: JPEG });
  assert.deepEqual((await store.list({ after: 0 })).map((r) => r.id), [1, 2, 3, 4, 5]);
  assert.deepEqual((await store.list({ after: 1 })).map((r) => r.id), [2, 3, 4, 5]);
  const queries = ddb.calls.filter((c) => c.input.KeyConditionExpression);
  assert.ok(queries.some((q) => q.input.ExclusiveStartKey), '続きのページを読んでいる');
});

// ---- セッション ----

const sessionItems = (ddb) => [...ddb.items.values()].filter((it) => it.pk === 'session');
const isTransact = (command) => command instanceof TransactWriteCommand;
const canceled = (...codes) => () => awsError('TransactionCanceledException', 'Transaction cancelled', {
  CancellationReasons: codes.map((Code) => ({ Code })),
});

test('FR6: 前からある写真は「これまでのテスト」で見える。記録と画像は書きかえず、同時に開いてもセッションは1回だけ作る', async () => {
  const s3 = createMockS3();
  const ddb = createMockDynamo();
  // 前の版が残した2枚
  const old = [1, 2].map((sk) => ({ pk: 'photo', sk, team: sk, score: 50 + sk, file: `photos/old-${sk}.jpg`, createdAt: '2026-12-20T00:00:00.000Z' }));
  for (const item of old) {
    ddb.items.set(`photo#${item.sk}`, item);
    s3.objects.set(`${BUCKET}/${item.file}`, JPEG);
  }
  ddb.items.set('counter#0', { pk: 'counter', sk: 0, n: 2 });
  const a = setup({ s3, ddb, seed: false }).sessions;
  const b = setup({ s3, ddb, seed: false }).sessions;

  const [fromA, fromB] = await Promise.all([a.listSessions(), b.listSessions()]);
  assert.deepEqual(fromA, fromB);
  assert.equal(fromA.length, 1);
  const { secret, ...first } = fromA[0];
  assert.match(secret, /^[0-9a-f]{32}$/);
  assert.deepEqual(first, { id: 1, name: 'これまでのテスト', status: 'open', photos: 2 }); // createdAt はない
  assert.deepEqual(await a.listSessions(), fromA);

  assert.deepEqual((await a.photosOf(1).list()).map((r) => [r.id, r.file]), [[1, 'photos/old-1.jpg'], [2, 'photos/old-2.jpg']]);
  assert.deepEqual([1, 2].map((sk) => ddb.items.get(`photo#${sk}`)), old);
  assert.equal(s3.calls.length, 0);
  // 続きの写真は、前からある番号のあとに付く
  assert.equal((await a.photosOf(1).add({ team: 1, score: 10, image: JPEG })).id, 3);
});

test('FR2, FR3: セッションを作ると番号と鍵が別になり、写真は番号が同じでも混ざらない', async () => {
  const { sessions, s3, ddb } = setup({ seed: false });
  const ane = await sessions.createSession({ name: '姉テスト' });
  const shogatsu = await sessions.createSession({ name: 'お正月' });
  assert.deepEqual([ane.id, shogatsu.id], [2, 3]);
  assert.notEqual(ane.secret, shogatsu.secret);
  assert.equal(ane.status, 'open');
  assert.ok(!Number.isNaN(Date.parse(ane.createdAt)));
  assert.deepEqual(await sessions.getSession(2), ane);

  const inAne = await sessions.photosOf(2).add({ team: 1, score: 10, image: JPEG });
  await sessions.photosOf(2).add({ team: 1, score: 20, image: JPEG });
  const inShogatsu = await sessions.photosOf(3).add({ team: 2, score: 99, image: JPEG });
  assert.deepEqual([inAne.id, inShogatsu.id], [1, 1]);

  assert.deepEqual((await sessions.photosOf(2).list()).map((r) => r.score), [10, 20]);
  assert.deepEqual(await sessions.photosOf(3).list(), [inShogatsu]);
  assert.deepEqual(await sessions.photosOf(3).get(1), inShogatsu);
  assert.equal(await sessions.photosOf(3).get(2), null);
  assert.deepEqual(await sessions.photosOf(1).list(), []);
  assert.deepEqual((await sessions.listSessions()).map((s) => [s.id, s.name, s.photos]),
    [[1, 'これまでのテスト', 0], [2, '姉テスト', 2], [3, 'お正月', 1]]);
  assert.equal(ddb.items.get('counter#2#0').n, 2);
  assert.equal(ddb.items.get('photo#3#1').score, 99);
  assert.equal(s3.objects.size, 3);
});

test('FR2: 同時に作っても番号は重ならない。取り合いに負け続けたらエラーにする', async () => {
  const ddb = createMockDynamo();
  const a = setup({ ddb, seed: false });
  const b = setup({ ddb, seed: false });
  const made = await Promise.all([a, b, a].map(({ sessions }, i) => sessions.createSession({ name: `${i}` })));
  assert.deepEqual(made.map((s) => s.id).sort(), [2, 3, 4]);
  assert.equal(sessionItems(ddb).length, 4);

  ddb.failNext(MAX_ATTEMPTS, () => awsError('ConditionalCheckFailedException', 'x'), PutCommand);
  await assert.rejects(a.sessions.createSession({ name: 'だめ' }), /番号を決められませんでした/);
  assert.equal(sessionItems(ddb).length, 4);
});

test('FR4, FR4.2: 閉じると写真を足せず、また開くと足せる。同じ操作をくり返しても、閉じた時刻は変わらない', async () => {
  const { sessions, s3, ddb, store } = setup();
  await store.add({ team: 1, score: 10, image: JPEG });
  const closed = await sessions.setSessionStatus(1, 'closed');
  assert.equal(closed.status, 'closed');
  assert.ok(!Number.isNaN(Date.parse(closed.closedAt)));
  ddb.items.get('session#1').closedAt = '2026-12-27T05:00:00.000Z';
  assert.equal((await sessions.setSessionStatus(1, 'closed')).closedAt, '2026-12-27T05:00:00.000Z');

  await assert.rejects(store.add({ team: 1, score: 20, image: JPEG }), SessionClosedError);
  assert.equal(s3.objects.size, 1);
  assert.equal((await store.list()).length, 1);

  assert.deepEqual(await sessions.setSessionStatus(1, 'open'), FIRST_SESSION); // closedAt は消える
  assert.deepEqual(await sessions.setSessionStatus(1, 'open'), FIRST_SESSION);
  assert.equal((await store.add({ team: 1, score: 20, image: JPEG })).id, 2);
});

test('NFR2: 画像を置いたあと、記録を書く前に閉じられたら、記録を残さず画像も消す。やり直しはしない', async () => {
  const { sessions, s3, ddb, sleeps, store } = setup();
  const send = s3.send.bind(s3);
  s3.send = async (command) => {
    const out = await send(command);
    if (command instanceof PutObjectCommand) await sessions.setSessionStatus(1, 'closed');
    return out;
  };
  await assert.rejects(store.add({ team: 1, score: 50, image: JPEG }), SessionClosedError);
  assert.equal(s3.objects.size, 0);
  assert.equal(photoItems(ddb).length, 0);
  assert.equal(ddb.items.has('counter#0'), false);
  assert.equal(ddb.calls.filter(isTransact).length, 1);
  assert.equal(sleeps.length, 0);
});

test('NFR2: 失敗の理由を位置で見分ける。セッションの条件ならすぐ断り、ぶつかっただけ・番号の取り合いならやり直す', async () => {
  const { s3, ddb, sleeps, store } = setup();
  const add = () => store.add({ team: 1, score: 50, image: JPEG });
  ddb.failNext(1, canceled('ConditionalCheckFailed', 'None', 'ConditionalCheckFailed'), TransactWriteCommand);
  await assert.rejects(add(), SessionClosedError);
  assert.equal(sleeps.length, 0);
  assert.equal(s3.objects.size, 0);

  ddb.failNext(1, canceled('None', 'None', 'TransactionConflict'), TransactWriteCommand);
  ddb.failNext(1, canceled('ConditionalCheckFailed', 'None', 'None'), TransactWriteCommand);
  assert.equal((await add()).id, 1);
  assert.equal(sleeps.length, 2);
});

test('NFR2: 閉じるのが送信中の写真とぶつかったら、少し待ってやり直す。続くときと、ほかの失敗は投げる', async () => {
  const { sessions, ddb, sleeps } = setup();
  const busy = () => awsError('TransactionConflictException', 'conflict');
  ddb.failNext(2, busy, UpdateCommand);
  assert.equal((await sessions.setSessionStatus(1, 'closed')).status, 'closed');
  assert.equal(sleeps.length, 2);

  ddb.failNext(MAX_ATTEMPTS, busy, UpdateCommand);
  await assert.rejects(sessions.setSessionStatus(1, 'open'), { name: 'TransactionConflictException' });
  ddb.failNext(1, () => awsError('ThrottlingException', 'slow down'), UpdateCommand);
  await assert.rejects(sessions.renewSessionSecret(1), { name: 'ThrottlingException' });
  assert.equal((await sessions.getSession(1)).status, 'closed');
});

test('FR5: URL を作り直すと乱数だけが変わり、写真は残る。ない番号の操作は null で、項目を作らない', async () => {
  const { sessions, ddb, store } = setup();
  await store.add({ team: 1, score: 10, image: JPEG });
  const renewed = await sessions.renewSessionSecret(1);
  assert.match(renewed.secret, /^[0-9a-f]{32}$/);
  assert.notEqual(renewed.secret, FIRST_SESSION.secret);
  assert.deepEqual({ ...renewed, secret: FIRST_SESSION.secret }, FIRST_SESSION);
  assert.deepEqual(await sessions.getSession(1), renewed);
  assert.equal((await store.list()).length, 1);

  for (const id of [9, 0, -1, 1.5, 1e20]) {
    assert.equal(await sessions.getSession(id), null, String(id));
    assert.equal(await sessions.setSessionStatus(id, 'closed'), null, String(id));
    assert.equal(await sessions.setSessionStatus(id, 'open'), null, String(id));
    assert.equal(await sessions.renewSessionSecret(id), null, String(id));
  }
  assert.deepEqual(sessionItems(ddb).map((it) => it.sk), [1]);
  await assert.rejects(sessions.photosOf(9).add({ team: 1, score: 1, image: JPEG }), SessionClosedError);
  assert.throws(() => sessions.photosOf('x'), /番号が正しくありません/);
});
