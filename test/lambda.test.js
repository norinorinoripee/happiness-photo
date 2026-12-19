import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../server/lambda.js';
import { createMockSsm, createMockDynamo, awsError, TEST_KEY } from './helpers/aws-mocks.js';

const ENV = {
  EVENT_KEY_PARAM: '/happiness-photo/event-key',
  TABLE_NAME: 'photos-table',
  PHOTOS_BUCKET: 'photos-bucket',
  PUBLIC_BASE_URL: 'https://photo.example.test',
};

// API Gateway HTTP API（ペイロード 2.0）の形のイベント
function httpEvent(method, rawPath) {
  return {
    version: '2.0',
    routeKey: '$default',
    rawPath,
    rawQueryString: '',
    headers: { host: 'abc123.execute-api.ap-northeast-1.amazonaws.com' },
    requestContext: {
      http: { method, path: rawPath, protocol: 'HTTP/1.1', sourceIp: '192.0.2.1', userAgent: 'test' },
      domainName: 'abc123.execute-api.ap-northeast-1.amazonaws.com',
      requestId: 'req-1',
      stage: '$default',
    },
    isBase64Encoded: false,
  };
}

function setup() {
  const ssm = createMockSsm({ parameters: { [ENV.EVENT_KEY_PARAM]: TEST_KEY } });
  const ddb = createMockDynamo();
  const logs = [];
  const logger = { error: (...args) => logs.push(args.join(' ')), log: () => {} };
  const handler = createHandler({ ssm, ddb, env: ENV, logger });
  return { ssm, ddb, logs, handler };
}

test('FR4.3: /api/healthz は鍵と表を確かめて {"ok":true} を返す。鍵の値は返さない', async () => {
  const { handler, ssm, ddb } = setup();
  const res = await handler(httpEvent('GET', '/api/healthz'));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.body), { ok: true });
  assert.ok(!res.body.includes(TEST_KEY));
  assert.match(res.headers['cache-control'], /no-store/);
  // SSM は復号して読み、DynamoDB は数え上げの項目を強い整合で1回読む
  assert.equal(ssm.calls[0].input.WithDecryption, true);
  assert.deepEqual(ddb.calls[0].input.Key, { pk: 'counter', sk: 0 });
  assert.equal(ddb.calls[0].input.ConsistentRead, true);

  // 2回目は鍵を読み直さない（起動時に一度だけ）
  await handler(httpEvent('GET', '/api/healthz'));
  assert.equal(ssm.calls.length, 1);
});

test('NFR4.4: SSM が失敗すると 500 になり、返事にもログにも鍵が出ない', async () => {
  const { handler, ssm, logs } = setup();
  ssm.failNext(1, () => awsError('AccessDeniedException', 'not authorized'));
  const res = await handler(httpEvent('GET', '/api/healthz'));
  assert.equal(res.statusCode, 500);
  assert.deepEqual(JSON.parse(res.body), { ok: false });
  assert.equal(logs.length, 1);
  assert.match(logs[0], /AccessDeniedException/);
  assert.ok(!logs.join('\n').includes(TEST_KEY));

  // 一時的な失敗なら、次の呼び出しで直る
  const again = await handler(httpEvent('GET', '/api/healthz'));
  assert.equal(again.statusCode, 200);
});

test('NFR3.9: DynamoDB が失敗すると /api/healthz は 500 になる', async () => {
  const { handler, ddb, logs } = setup();
  ddb.failNext(1, () => awsError('ResourceNotFoundException', 'table not found'));
  const res = await handler(httpEvent('GET', '/api/healthz'));
  assert.equal(res.statusCode, 500);
  assert.match(logs[0], /ResourceNotFoundException/);
});

test('知らないパスと GET 以外は 404', async () => {
  const { handler, ssm } = setup();
  for (const [method, path] of [['GET', '/'], ['GET', '/api/healthz/x'], ['POST', '/api/healthz'], ['GET', '/e/x/board']]) {
    const res = await handler(httpEvent(method, path));
    assert.equal(res.statusCode, 404, `${method} ${path}`);
  }
  assert.equal(ssm.calls.length, 0);
});
