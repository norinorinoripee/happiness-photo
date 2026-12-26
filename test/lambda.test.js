import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { createHandler } from '../server/lambda.js';
import { createMockSsm, createMockS3, createMockDynamo, awsError, seedSession, SESSION_KEY, TEST_KEY } from './helpers/aws-mocks.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
const ENV = {
  EVENT_KEY_PARAM: '/happiness-photo/event-key',
  TABLE_NAME: 'photos-table',
  PHOTOS_BUCKET: 'photos-bucket',
  PUBLIC_BASE_URL: 'https://photo.example.test',
};
const API_HOST = 'abc123.execute-api.ap-northeast-1.amazonaws.com';

// API Gateway HTTP API（ペイロード 2.0）の形のイベント
function httpEvent(method, rawPath, { body, rawQueryString = '', headers = {} } = {}) {
  return {
    version: '2.0',
    routeKey: '$default',
    rawPath,
    rawQueryString,
    headers: {
      host: API_HOST,
      'x-forwarded-proto': 'https',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    requestContext: {
      accountId: '123456789012',
      apiId: 'abc123',
      domainName: API_HOST,
      http: { method, path: rawPath, protocol: 'HTTP/1.1', sourceIp: '192.0.2.1', userAgent: 'test' },
      requestId: `req-${Math.random()}`,
      routeKey: '$default',
      stage: '$default',
      time: '01/Jan/2027:10:00:00 +0000',
      timeEpoch: 1798797600000,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    isBase64Encoded: false,
  };
}

function setup({ key = TEST_KEY, env = {}, bedrock } = {}) {
  const ssm = createMockSsm({ parameters: { [ENV.EVENT_KEY_PARAM]: key } });
  const ddb = seedSession(createMockDynamo());
  const s3 = createMockS3();
  const logs = [];
  const logger = { error: (...args) => logs.push(args.join(' ')), log: () => {}, info: () => {}, warn: () => {} };
  const handler = createHandler({ ssm, ddb, s3, bedrock, env: { ...ENV, ...env }, logger });
  return { ssm, ddb, s3, logs, handler };
}

// アプリの予期しないエラーのログ（1周目の console.error）を、テストのあいだだけ集める
async function captureConsoleError(fn) {
  const orig = console.error;
  const lines = [];
  console.error = (...args) => lines.push(args.map(String).join(' '));
  try {
    return { result: await fn(), lines };
  } finally {
    console.error = orig;
  }
}

test('FR4.3: /api/healthz は鍵を読めて表を読めたら {"ok":true} を返す。鍵は一度だけ読む', async () => {
  const { handler, ssm, ddb } = setup();
  const res = await handler(httpEvent('GET', '/api/healthz'));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.body), { ok: true });
  assert.ok(!res.body.includes(TEST_KEY));
  assert.equal(ssm.calls[0].input.WithDecryption, true);
  const get = ddb.calls.find((c) => c instanceof GetCommand);
  assert.deepEqual(get.input.Key, { pk: 'counter', sk: 0 });
  assert.equal(get.input.ConsistentRead, true);

  await handler(httpEvent('GET', '/api/healthz'));
  assert.equal(ssm.calls.length, 1);
});

test('NFR4.4: SSM が失敗すると 500 になり、返事にもログにも鍵が出ない。次の呼び出しで直る', async () => {
  const { handler, ssm, logs } = setup();
  ssm.failNext(1, () => awsError('AccessDeniedException', 'not authorized'));
  const res = await handler(httpEvent('GET', '/api/healthz'));
  assert.equal(res.statusCode, 500);
  assert.ok(!res.body.includes(TEST_KEY));
  assert.equal(logs.length, 1);
  assert.match(logs[0], /起動できません: AccessDeniedException/);
  assert.ok(!logs.join('\n').includes(TEST_KEY));

  const again = await handler(httpEvent('GET', '/api/healthz'));
  assert.equal(again.statusCode, 200);
  assert.equal(ssm.calls.length, 2);
});

test('NFR3.9: DynamoDB を読めないとき /api/healthz は 500 になり、ログの中に鍵が出ない', async () => {
  const { handler, ddb } = setup();
  ddb.failNext(1, () => awsError('ResourceNotFoundException', 'table not found'), GetCommand);
  const { result: res, lines } = await captureConsoleError(() => handler(httpEvent('GET', '/api/healthz')));
  assert.equal(res.statusCode, 500);
  assert.ok(lines.some((l) => l.includes('ResourceNotFoundException')));
  assert.ok(!lines.join('\n').includes(TEST_KEY));
});

test('NFR4.1: 知らないパス、鍵の違うパス、GET 以外の /api/healthz は 404', async () => {
  const { handler } = setup();
  for (const [method, path] of [
    ['GET', '/'],
    ['GET', '/api/healthz/x'],
    ['POST', '/api/healthz'],
    ['GET', '/e/wrong-key-0123456789abcdef/board'],
    ['GET', '/api/e/wrong-key-0123456789abcdef/photos'],
  ]) {
    const res = await handler(httpEvent(method, path));
    assert.equal(res.statusCode, 404, `${method} ${path}`);
  }
});

test('FR1, FR1.1: HTTP API の形のイベントで、撮影ページ・写真を送る・一覧・QR が動く（QR は PUBLIC_BASE_URL）', async () => {
  const { handler, s3, ddb } = setup();

  const page = await handler(httpEvent('GET', `/e/${SESSION_KEY}/team/2`));
  assert.equal(page.statusCode, 200);
  assert.match(page.headers['content-type'], /text\/html/);
  const html = page.isBase64Encoded ? Buffer.from(page.body, 'base64').toString('utf8') : page.body;
  assert.match(html, /data-testid="capture-button"/);

  const image = `data:image/jpeg;base64,${JPEG.toString('base64')}`;
  const posted = await handler(httpEvent('POST', `/api/e/${SESSION_KEY}/photos`, { body: { team: 2, score: 91, image } }));
  assert.equal(posted.statusCode, 201);
  const { photo } = JSON.parse(posted.body);
  assert.equal(photo.id, 1);
  assert.equal(s3.objects.size, 1);
  assert.equal([...ddb.items.values()].filter((it) => it.pk === 'photo').length, 1);

  const list = await handler(httpEvent('GET', `/api/e/${SESSION_KEY}/photos`, { rawQueryString: 'after=0' }));
  assert.equal(list.statusCode, 200);
  assert.deepEqual(JSON.parse(list.body).photos.map((p) => [p.id, p.team, p.score]), [[1, 2, 91]]);

  const qr = await handler(httpEvent('GET', `/api/e/${SESSION_KEY}/qr`));
  const items = JSON.parse(qr.body).items;
  assert.equal(items[1].url, `https://photo.example.test/e/${SESSION_KEY}/team/2?openExternalBrowser=1`);
  assert.ok(!qr.body.includes(API_HOST));
});

test('セッション FR1, FR2, FR4: HTTP API の形のイベントで、作る・送る・閉じる・送れない、が動く。管理の鍵を URL に入れると 404', async () => {
  const { handler, s3 } = setup();
  const admin = async (method, path, body) => {
    const res = await handler(httpEvent(method, `/api/kanri/${path}`, { body, headers: { 'x-admin-key': TEST_KEY } }));
    return { status: res.statusCode, ...JSON.parse(res.body) };
  };
  const { status, session } = await admin('POST', 'sessions', { name: 'お正月' });
  assert.equal(status, 201);
  const [, key] = session.qrUrl.match(/^https:\/\/photo\.example\.test\/e\/(2-[0-9a-f]{32})\/qr\?openExternalBrowser=1$/);

  const image = `data:image/jpeg;base64,${JPEG.toString('base64')}`;
  const send = () => handler(httpEvent('POST', `/api/e/${key}/photos`, { body: { team: 2, score: 91, image } }));
  assert.equal((await send()).statusCode, 201);
  assert.equal((await admin('POST', 'sessions/2/close')).session.status, 'closed');
  const refused = await send();
  assert.equal(refused.statusCode, 409);
  assert.equal(JSON.parse(refused.body).code, 'closed');
  assert.equal(s3.objects.size, 1);
  assert.deepEqual((await admin('GET', 'sessions')).sessions.map((s) => [s.id, s.status, s.photos]), [[1, 'open', 0], [2, 'closed', 1]]);

  assert.equal((await handler(httpEvent('GET', '/api/kanri/sessions'))).statusCode, 404);
  assert.equal((await handler(httpEvent('GET', `/e/${TEST_KEY}/board`))).statusCode, 404);
});

test('NFR2.1: 写真の取得は isBase64Encoded: true で返り、戻したバイトが元の JPEG と同じ', async () => {
  const { handler } = setup();
  const image = `data:image/jpeg;base64,${JPEG.toString('base64')}`;
  const posted = await handler(httpEvent('POST', `/api/e/${SESSION_KEY}/photos`, { body: { team: 1, score: 50, image } }));
  const { photo } = JSON.parse(posted.body);

  const res = await handler(httpEvent('GET', `/api/e/${SESSION_KEY}/photos/${photo.id}.jpg`));
  assert.equal(res.statusCode, 200);
  assert.equal(res.isBase64Encoded, true);
  assert.equal(res.headers['content-type'], 'image/jpeg');
  assert.equal(res.headers['cache-control'], 'private, no-store');
  assert.deepEqual(Buffer.from(res.body, 'base64'), JPEG);
});

test('NFR6, NFR1: モデルの名前があるときだけ Bedrock を呼ぶ。空なら呼ばず、クライアントがなくても起動は止まらない', async () => {
  const modelId = 'jp.anthropic.claude-haiku-5-5';
  const makeBedrock = () => {
    const calls = [];
    return {
      calls,
      send: async (command) => {
        calls.push(command.input.modelId);
        return {
          stopReason: 'end_turn',
          output: { message: { content: [{ text: '{"comment":"きまったー！","topicClear":false}' }] } },
          usage: { inputTokens: 1, outputTokens: 1 },
        };
      },
    };
  };
  const cases = [
    { env: { COMMENT_MODEL_ID: modelId }, bedrock: makeBedrock(), comment: 'きまったー！', called: [modelId], errors: 0 },
    { env: { COMMENT_MODEL_ID: '' }, bedrock: makeBedrock(), comment: undefined, called: [], errors: 0 },
    { env: { COMMENT_MODEL_ID: modelId }, bedrock: undefined, comment: undefined, called: [], errors: 1 },
  ];
  const image = `data:image/jpeg;base64,${JPEG.toString('base64')}`;
  for (const { env, bedrock, comment, called, errors } of cases) {
    const { handler, logs } = setup({ env, bedrock });
    await handler(httpEvent('POST', `/api/e/${SESSION_KEY}/photos`, { body: { team: 1, score: 50, image } }));
    const res = await handler(httpEvent('POST', `/api/e/${SESSION_KEY}/photos/1/comment`));
    assert.equal(res.statusCode, 200);
    assert.equal(JSON.parse(res.body).photo.comment, comment);
    assert.deepEqual(bedrock?.calls ?? [], called);
    assert.equal(logs.length, errors);
  }
});

test('NFR4.3, NFR4.4: SSM の鍵が短い・使えない文字を含むときは起動を失敗にし（500）、鍵の値をログにも返事にも出さない', async () => {
  for (const badKey of ['short-key-123', 'has space in the key!!', '']) {
    const { handler, logs } = setup({ key: badKey });
    const res = await handler(httpEvent('GET', '/api/healthz'));
    assert.equal(res.statusCode, 500, JSON.stringify(badKey));
    assert.equal(logs.length, 1);
    assert.match(logs[0], /起動できません/);
    if (badKey) {
      assert.ok(!logs[0].includes(badKey), 'ログに鍵が出ている');
      assert.ok(!res.body.includes(badKey), '返事に鍵が出ている');
    }
  }
  // 環境変数が足りないときも、理由をログに書いて 500
  const ssm = createMockSsm({ parameters: { [ENV.EVENT_KEY_PARAM]: TEST_KEY } });
  const logs = [];
  const handler = createHandler({
    ssm, ddb: createMockDynamo(), s3: createMockS3(),
    env: { ...ENV, PHOTOS_BUCKET: '' },
    logger: { error: (m) => logs.push(m) },
  });
  const res = await handler(httpEvent('GET', '/api/healthz'));
  assert.equal(res.statusCode, 500);
  assert.match(logs[0], /PHOTOS_BUCKET/);
  assert.throws(() => createHandler({ ssm, ddb: createMockDynamo() }), /クライアントが必要/);
});
