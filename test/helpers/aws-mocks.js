// テスト用の AWS の差し替え（メモリの上で動く。AWS にもネットワークにもつながない。NFR5.2）
// どれも本物のクライアントと同じく send(command) を持ち、読み書きの前に await を挟む
// （同時の取り合いを再現するため）。2つの置き場（別の Lambda のつもり）が同じ差し替えを共有できる。
import { GetParameterCommand } from '@aws-sdk/client-ssm';
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { GetCommand, PutCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

export const TEST_KEY = 'test-key-0123456789abcdef'; // 管理の鍵

// 置き場に先に入れておく、鍵の決まったセッション1
export const FIRST_SESSION = { id: 1, name: 'これまでのテスト', secret: '0123456789abcdef'.repeat(2), status: 'open' };
export const SESSION_KEY = `1-${FIRST_SESSION.secret}`;

export function seedSession(ddb, { id, ...fields } = FIRST_SESSION) {
  ddb.items.set(`session#${id}`, { pk: 'session', sk: id, ...fields });
  return ddb;
}

export function awsError(name, message, extra = {}) {
  const err = new Error(message);
  err.name = name;
  Object.assign(err, extra);
  return err;
}

// 「次の N 回は失敗する」設定。only を渡すと、そのコマンドのときだけ失敗させる
export function makeFailures() {
  const queue = [];
  return {
    failNext(times, makeError, only) {
      for (let i = 0; i < times; i++) queue.push({ makeError, only });
    },
    take(command) {
      const index = queue.findIndex((f) => !f.only || command instanceof f.only);
      if (index === -1) return null;
      const [f] = queue.splice(index, 1);
      return f.makeError();
    },
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

// SSM：GetParameterCommand に決めた値を返すか、決めたエラーを投げる
export function createMockSsm({ parameters = {} } = {}) {
  const failures = makeFailures();
  const calls = [];
  return {
    calls,
    failNext: failures.failNext,
    async send(command) {
      calls.push(command);
      await tick();
      if (!(command instanceof GetParameterCommand)) {
        throw new Error(`SSM の差し替え: 知らないコマンド ${command.constructor.name}`);
      }
      const failure = failures.take(command);
      if (failure) throw failure;
      const name = command.input.Name;
      if (!Object.hasOwn(parameters, name)) {
        throw awsError('ParameterNotFound', `パラメータがありません: ${name}`);
      }
      return { Parameter: { Name: name, Type: 'SecureString', Value: parameters[name] } };
    },
  };
}

// S3：Put / Get / Delete をメモリの Map に読み書きする
export function createMockS3() {
  const failures = makeFailures();
  const objects = new Map();
  const calls = [];
  return {
    calls,
    objects,
    failNext: failures.failNext,
    async send(command) {
      calls.push(command);
      await tick();
      const failure = failures.take(command);
      if (failure) throw failure;
      const { Bucket, Key } = command.input;
      const id = `${Bucket}/${Key}`;
      if (command instanceof PutObjectCommand) {
        objects.set(id, Buffer.from(command.input.Body));
        return {};
      }
      if (command instanceof GetObjectCommand) {
        if (!objects.has(id)) throw awsError('NoSuchKey', `ありません: ${Key}`);
        const bytes = new Uint8Array(objects.get(id));
        return { Body: { transformToByteArray: async () => bytes } };
      }
      if (command instanceof DeleteObjectCommand) {
        objects.delete(id);
        return {};
      }
      throw new Error(`S3 の差し替え: 知らないコマンド ${command.constructor.name}`);
    },
  };
}

// DynamoDB（@aws-sdk/lib-dynamodb の形）：項目を pk と sk で持つ。
// TransactWrite は、Put と ConditionCheck の条件をすべて確かめてから全部を書き、
// 1つでも合わなければ何も書かずに TransactionCanceledException を投げる。
// 本物と同じく、別名にしていない予約語と、使っていない別名・値は断る。
const RESERVED = new Set(['name', 'status', 'comment']);

function validationError(message) {
  return awsError('ValidationException', message);
}

function checkExpressions({
  ConditionExpression = '', UpdateExpression = '',
  ExpressionAttributeNames: names = {}, ExpressionAttributeValues: values = {},
}) {
  const tokens = `${ConditionExpression} ${UpdateExpression}`.match(/[#:]?\w+/g) ?? [];
  const reserved = tokens.find((token) => RESERVED.has(token));
  if (reserved) throw validationError(`予約語: ${reserved}`);
  const unused = [...Object.keys(names), ...Object.keys(values)].find((key) => !tokens.includes(key));
  if (unused) throw validationError(`使っていない: ${unused}`);
  const unknown = tokens.find((t) => (t[0] === '#' && !Object.hasOwn(names, t)) || (t[0] === ':' && !Object.hasOwn(values, t)));
  if (unknown) throw validationError(`決めていない: ${unknown}`);
}

export function createMockDynamo({ pageSize = Infinity } = {}) {
  const failures = makeFailures();
  const items = new Map();
  const calls = [];
  const keyOf = (item) => `${item.pk}#${item.sk}`;

  // 条件：attribute_exists / attribute_not_exists、#x = :v、#x <> :v を AND でつないだもの
  function conditionHolds(input) {
    checkExpressions(input);
    const { ConditionExpression, ExpressionAttributeNames: names = {}, ExpressionAttributeValues: values = {} } = input;
    if (!ConditionExpression) return true;
    const current = items.get(keyOf(input.Item ?? input.Key)) ?? {};
    return ConditionExpression.split(' AND ').every((part) => {
      const exists = part.match(/^attribute_(not_)?exists\((\w+)\)$/);
      if (exists) return Object.hasOwn(current, exists[2]) !== Boolean(exists[1]);
      const compare = part.match(/^(#\w+) (=|<>) (:\w+)$/);
      if (!compare) throw new Error(`DynamoDB の差し替え: 知らない条件 ${part}`);
      return (current[names[compare[1]]] === values[compare[3]]) === (compare[2] === '=');
    });
  }

  function requireCondition(input) {
    if (!conditionHolds(input)) throw awsError('ConditionalCheckFailedException', 'The conditional request failed');
  }

  // 1件の書きかえ：SET と、そのあとの REMOVE だけを扱う
  function update(input) {
    requireCondition(input);
    const { Key, UpdateExpression, ReturnValues, ExpressionAttributeNames: names = {}, ExpressionAttributeValues: values = {} } = input;
    const attrOf = (token) => (token.startsWith('#') ? names[token] : token);
    const next = { ...Key, ...items.get(keyOf(Key)) };
    const clauses = UpdateExpression.match(/^SET (.+?)(?: REMOVE (\w+))?$/);
    if (!clauses) throw new Error(`DynamoDB の差し替え: 知らない書きかえ ${UpdateExpression}`);
    for (const part of clauses[1].split(', ')) {
      const m = part.match(/^(#?\w+) = (:\w+)$/);
      if (!m) throw new Error(`DynamoDB の差し替え: 知らない書きかえ ${part}`);
      next[attrOf(m[1])] = values[m[2]];
    }
    if (clauses[2]) delete next[clauses[2]];
    items.set(keyOf(Key), next);
    return ReturnValues === 'ALL_NEW' ? { Attributes: structuredClone(next) } : {};
  }

  return {
    calls,
    items,
    failNext: failures.failNext,
    async send(command) {
      calls.push(command);
      await tick();
      const failure = failures.take(command);
      if (failure) throw failure;
      if (command instanceof GetCommand) {
        const item = items.get(keyOf(command.input.Key));
        return { Item: item ? structuredClone(item) : undefined };
      }
      if (command instanceof QueryCommand) {
        const { ExpressionAttributeValues: v, ExclusiveStartKey: start, KeyConditionExpression: expr } = command.input;
        if (expr !== 'pk = :pk AND sk > :after') throw new Error(`DynamoDB の差し替え: 知らない問い合わせ ${expr}`);
        const all = [...items.values()]
          .filter((it) => it.pk === v[':pk'] && it.sk > v[':after'] && (!start || it.sk > start.sk))
          .sort((a, b) => a.sk - b.sk);
        const page = all.slice(0, pageSize);
        const more = all.length > page.length;
        return {
          Items: page.map((it) => structuredClone(it)),
          LastEvaluatedKey: more ? { pk: page.at(-1).pk, sk: page.at(-1).sk } : undefined,
        };
      }
      if (command instanceof UpdateCommand) return update(command.input);
      if (command instanceof PutCommand) {
        requireCondition(command.input);
        items.set(keyOf(command.input.Item), structuredClone(command.input.Item));
        return {};
      }
      if (command instanceof TransactWriteCommand) {
        const steps = command.input.TransactItems.map((t) => t.Put ?? t.ConditionCheck);
        if (steps.some((s) => !s)) throw new Error('DynamoDB の差し替え: Put と ConditionCheck 以外のトランザクションは扱わない');
        // 条件の確かめと書き込みのあいだに await を挟まない（本物と同じく、まとめて1回で行う）
        const reasons = steps.map((p) => (conditionHolds(p) ? { Code: 'None' } : { Code: 'ConditionalCheckFailed' }));
        if (reasons.some((r) => r.Code !== 'None')) {
          throw awsError('TransactionCanceledException', 'Transaction cancelled', { CancellationReasons: reasons });
        }
        for (const { Item } of steps) if (Item) items.set(keyOf(Item), structuredClone(Item));
        return {};
      }
      throw new Error(`DynamoDB の差し替え: 知らないコマンド ${command.constructor.name}`);
    },
  };
}
