// Lambda の入口（最小の版）（FR4.3、NFR3.9、NFR5.2）
// 端から端まで通すための最初の版。/api/healthz だけを返し、ほかのパスは 404。
// （本物のアプリはこのあとの版で載せる）
//
// 環境変数:
//   EVENT_KEY_PARAM  鍵の SSM パラメータの名前（値ではない）
//   TABLE_NAME       記録と番号の DynamoDB の表
// AWS のクライアントは createHandler の引数で差し替えられる（テストでは AWS につながない）。
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

function respond(statusCode, body) {
  return { statusCode, headers: JSON_HEADERS, body: JSON.stringify(body) };
}

function requireEnv(env, name) {
  const value = env[name];
  if (!value) throw new Error(`環境変数 ${name} がありません`);
  return value;
}

export function createHandler({ ssm, ddb, env = process.env, logger = console }) {
  if (!ssm || !ddb) throw new Error('createHandler: ssm と ddb のクライアントが必要です');
  let eventKey = null;

  // 鍵は一度だけ読み、メモリに持つ。値はどこにも出さない
  async function loadEventKey() {
    if (eventKey) return eventKey;
    const out = await ssm.send(new GetParameterCommand({
      Name: requireEnv(env, 'EVENT_KEY_PARAM'),
      WithDecryption: true,
    }));
    const value = out?.Parameter?.Value;
    if (typeof value !== 'string' || value.length === 0) throw new Error('鍵のパラメータが空です');
    eventKey = value;
    return eventKey;
  }

  // 数え上げの項目を1回だけ読む（中身は返さない）
  async function pingTable() {
    await ddb.send(new GetCommand({
      TableName: requireEnv(env, 'TABLE_NAME'),
      Key: { pk: 'counter', sk: 0 },
      ConsistentRead: true,
    }));
  }

  return async function handler(event) {
    const method = event?.requestContext?.http?.method;
    const path = event?.rawPath;
    if (method !== 'GET' || path !== '/api/healthz') {
      return { statusCode: 404, headers: { 'content-type': 'text/plain; charset=utf-8' }, body: '見つかりません' };
    }
    try {
      await loadEventKey();
      await pingTable();
      return respond(200, { ok: true });
    } catch (err) {
      // 鍵の値はログにも返事にも出さない（エラーの名前と理由の文だけ）
      logger.error(`[${new Date().toISOString()}] GET /api/healthz: ${err?.name || 'Error'}: ${err?.message || err}`);
      return respond(500, { ok: false });
    }
  };
}

let defaultHandler;

export async function handler(event) {
  if (!defaultHandler) {
    const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
    defaultHandler = createHandler({ ssm: new SSMClient({}), ddb });
  }
  return defaultHandler(event);
}
