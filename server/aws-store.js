// AWS の置き場：写真の画像は S3、セッション・記録・番号は DynamoDB（FR2〜FR6、NFR2）
// つなぎ口は手元の置き場（server/store.js）と同じ（photosOf のほかは、すべて非同期）:
//   listSessions()          -> Promise<session[]>  番号の小さい順。photos（枚数）も付ける
//   createSession({ name }) -> Promise<session>
//   getSession(id)          -> Promise<session | null>
//   setSessionStatus(id, 'open' | 'closed') -> Promise<session | null>  ない番号なら null
//   renewSessionSecret(id)  -> Promise<session | null>                  ない番号なら null
//   photosOf(id)            -> そのセッションの写真の置き場:
//     add({ team, score, image, topic? }) -> Promise<record>  閉じていたら SessionClosedError
//     list({ after })                     -> Promise<record[]>  番号の小さい順
//     get(id)                             -> Promise<record | null>
//     readImage(record)                   -> Promise<Buffer>
//     claimComment(id)                    -> Promise<boolean>  ひとことを AI に頼む印を付けられたら true
//     setComment(id, { comment, topicClear }) -> Promise<record>
// セッションの記録の形は server/sessions.js。
// 写真の記録: { id, team, score, file, createdAt, topic?, comment?, topicClear? }（file は S3 のキー photos/<UUID>.jpg。
//       topic はお題があるとき、comment はひとことができたとき、topicClear はお題ができていたときだけ）
//
// Lambda は複数が同時に動くので、番号はメモリに持たず DynamoDB の1つの項目でだけ数える。
// 表の項目:
//   セッション:     pk="session", sk=番号, name, secret, status, createdAt, closedAt（閉じているときだけ）
//   番号の数え上げ: pk="counter#<セッションの番号>", sk=0, n=最後に使った番号
//   写真の記録:     pk="photo#<セッションの番号>",   sk=番号, team, score, file, createdAt, topic（あるときだけ）,
//                   comment, topicClear（ひとことができたあと）, commentRequestedAt（AI に頼んだ印。外には返さない）
//   セッション1だけは、前からある pk="counter" と pk="photo" をそのまま使う（FR6）
// 数え上げと記録を1つのトランザクションで書くので、番号 N の記録が見えるときは、
// N より小さい番号の記録もすべて見える（after での取りこぼしが起きない）。
// 同じトランザクションで、セッションがひらいていることも確かめる（閉じたあとに写真が増えない）。
import { randomUUID } from 'node:crypto';
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { GetCommand, PutCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { FIRST_SESSION_ID, SessionClosedError, isSessionId, newFirstSession, newSecret, newSession } from './sessions.js';

const SESSION_PK = 'session';
const KEY_PREFIX = 'photos/';
const OPEN_CONDITION_INDEX = 2; // 写真のトランザクションの中で、セッションの状態を確かめる場所
export const MAX_ATTEMPTS = 5;

function cancellationCodes(err) {
  if (err?.name !== 'TransactionCanceledException' || !Array.isArray(err.CancellationReasons)) return [];
  return err.CancellationReasons.map((r) => r?.Code);
}

// 番号の取り合いに負けた（同時に別の写真が先に番号を取った）か、ほかの書き込みとぶつかったときの失敗か
export function isConditionFailure(err) {
  return cancellationCodes(err).some((code) => code === 'ConditionalCheckFailed' || code === 'TransactionConflict');
}

// セッションが閉じていたための失敗か。番号の取り合いとは、理由の位置で見分ける
function isClosedFailure(err) {
  return cancellationCodes(err)[OPEN_CONDITION_INDEX] === 'ConditionalCheckFailed';
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// 10〜50ミリ秒のばらつき
const defaultBackoff = () => 10 + Math.random() * 40;

// お題がない記録には、topic の項目を作らない
const topicOf = ({ topic }) => (topic ? { topic } : {});

// 外に返す記録。AI に頼んだ印（commentRequestedAt）は入れない
function toRecord(item) {
  return {
    id: item.sk,
    team: item.team,
    score: item.score,
    file: item.file,
    createdAt: item.createdAt,
    ...topicOf(item),
    ...(item.comment ? { comment: item.comment } : {}),
    ...(item.topicClear ? { topicClear: true } : {}),
  };
}

// セッションごとの項目の種類。前からある写真（セッション1）は、記録を動かさない（FR6）
function pksOf(sessionId) {
  const suffix = sessionId === FIRST_SESSION_ID ? '' : `#${sessionId}`;
  return { photoPk: `photo${suffix}`, counterPk: `counter${suffix}` };
}

function toSession({ pk, sk, ...fields }) {
  return { id: sk, ...fields };
}

export function createAwsStore({
  s3,
  ddb,
  bucket,
  table,
  randomId = randomUUID,
  sleep = defaultSleep,
  backoff = defaultBackoff,
  now = () => new Date(),
  logger = console,
}) {
  if (!s3 || !ddb) throw new Error('createAwsStore: s3 と ddb のクライアントが必要です');
  if (!bucket) throw new Error('createAwsStore: 写真の S3 の名前（PHOTOS_BUCKET）がありません');
  if (!table) throw new Error('createAwsStore: DynamoDB の表の名前（TABLE_NAME）がありません');

  async function getItem(pk, sk) {
    const out = await ddb.send(new GetCommand({ TableName: table, Key: { pk, sk }, ConsistentRead: true }));
    return out.Item;
  }

  // 同じ pk の項目を、番号の小さい順に全部読む
  async function queryAll(pk, after) {
    const items = [];
    let startKey;
    do {
      const out = await ddb.send(new QueryCommand({
        TableName: table,
        KeyConditionExpression: 'pk = :pk AND sk > :after',
        ExpressionAttributeValues: { ':pk': pk, ':after': after },
        ConsistentRead: true,
        ScanIndexForward: true,
        ...(startKey ? { ExclusiveStartKey: startKey } : {}),
      }));
      items.push(...(out.Items || []));
      // ページが分かれたら続きも読む
      startKey = out.LastEvaluatedKey;
    } while (startKey);
    return items;
  }

  async function readCounter(counterPk) {
    const item = await getItem(counterPk, 0);
    return item ? { exists: true, n: Number(item.n) } : { exists: false, n: 0 };
  }

  // ---- 写真 ----

  function photosOf(sessionId) {
    if (!isSessionId(sessionId)) throw new Error(`photosOf: セッションの番号が正しくありません (${sessionId})`);
    const { photoPk, counterPk } = pksOf(sessionId);
    const counterKey = { pk: counterPk, sk: 0 };

    function claimNumber(counter, record) {
      // 数え上げを n+1 にする（条件：今も n であること。初回はまだないこと）
      const bump = counter.exists
        ? {
          Put: {
            TableName: table,
            Item: { ...counterKey, n: record.id },
            ConditionExpression: '#n = :n',
            ExpressionAttributeNames: { '#n': 'n' },
            ExpressionAttributeValues: { ':n': counter.n },
          },
        }
        : {
          Put: {
            TableName: table,
            Item: { ...counterKey, n: record.id },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        };
      // 番号 n+1 の記録を書く（条件：まだないこと）
      const put = {
        Put: {
          TableName: table,
          Item: {
            pk: photoPk,
            sk: record.id,
            team: record.team,
            score: record.score,
            file: record.file,
            createdAt: record.createdAt,
            ...topicOf(record),
          },
          ConditionExpression: 'attribute_not_exists(pk)',
        },
      };
      // セッションがひらいていることを確かめる（NFR2）。場所は OPEN_CONDITION_INDEX
      const checkOpen = {
        ConditionCheck: {
          TableName: table,
          Key: { pk: SESSION_PK, sk: sessionId },
          ConditionExpression: '#status = :open',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':open': 'open' },
        },
      };
      return ddb.send(new TransactWriteCommand({ TransactItems: [bump, put, checkOpen] }));
    }

    async function add({ team, score, image, topic }) {
      if (!Buffer.isBuffer(image)) throw new Error('add: image は Buffer である必要があります');
      if (!Number.isInteger(team) || !Number.isInteger(score)) throw new Error('add: team と score は整数にしてください');

      // 1. 画像を最終の名前で S3 に書く（あとで名前を変えたり移したりはしない）
      const file = `${KEY_PREFIX}${randomId()}.jpg`;
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: file, Body: image, ContentType: 'image/jpeg' }));

      try {
        const createdAt = now().toISOString();
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
          // 2. 数え上げを強い整合で読む
          const counter = await readCounter(counterPk);
          const record = { id: counter.n + 1, team, score, file, createdAt, ...topicOf({ topic }) };
          try {
            // 3. 数え上げと記録を1つのトランザクションで書く
            await claimNumber(counter, record);
            return record;
          } catch (err) {
            if (isClosedFailure(err)) throw new SessionClosedError();
            if (!isConditionFailure(err)) throw err;
            // 4. 取り合いに負けたら、少し待って読み直す
            if (attempt < MAX_ATTEMPTS) await sleep(backoff());
          }
        }
        throw new Error(`番号を決められませんでした（${MAX_ATTEMPTS} 回とも、ほかの写真と取り合いになりました）`);
      } catch (err) {
        // 5. 記録に残せなかった画像は消してから、呼び出し元にエラーを返す
        try {
          await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: file }));
        } catch (cleanupErr) {
          logger.error(`画像の後片付けに失敗 (${file}):`, cleanupErr?.name || cleanupErr);
        }
        throw err;
      }
    }

    async function list({ after } = {}) {
      return (await queryAll(photoPk, Number.isInteger(after) && after > 0 ? after : 0)).map(toRecord);
    }

    async function get(id) {
      if (!Number.isInteger(id) || id < 1) return null;
      const item = await getItem(photoPk, id);
      return item ? toRecord(item) : null;
    }

    async function readImage(record) {
      const key = record?.file;
      if (typeof key !== 'string' || !key.startsWith(KEY_PREFIX) || key.includes('..')) {
        throw new Error('readImage: 記録の画像の場所が正しくありません');
      }
      const out = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      if (!out.Body || typeof out.Body.transformToByteArray !== 'function') {
        throw new Error(`readImage: S3 から画像を読めませんでした (${key})`);
      }
      return Buffer.from(await out.Body.transformToByteArray());
    }

    // ひとことを AI に頼む印を付ける。もう頼んでいる・記録がないときは false。
    // 条件つきの書きかえなので、同時に頼まれても true になるのは1つだけ（FR1.3）
    async function claimComment(id) {
      try {
        await ddb.send(new UpdateCommand({
          TableName: table,
          Key: { pk: photoPk, sk: id },
          UpdateExpression: 'SET commentRequestedAt = :now',
          ConditionExpression: 'attribute_exists(pk) AND attribute_not_exists(commentRequestedAt)',
          ExpressionAttributeValues: { ':now': now().toISOString() },
        }));
        return true;
      } catch (err) {
        if (err?.name === 'ConditionalCheckFailedException') return false;
        throw err;
      }
    }

    // ひとことを記録に足す。topicClear は真のときだけ項目を作る。記録がなければエラー（FR1.2、FR2）
    async function setComment(id, { comment, topicClear }) {
      const out = await ddb.send(new UpdateCommand({
        TableName: table,
        Key: { pk: photoPk, sk: id },
        // comment は DynamoDB の予約語なので、別名で書く
        UpdateExpression: `SET #comment = :comment${topicClear ? ', topicClear = :clear' : ''}`,
        ConditionExpression: 'attribute_exists(pk)',
        ExpressionAttributeNames: { '#comment': 'comment' },
        ExpressionAttributeValues: { ':comment': comment, ...(topicClear ? { ':clear': true } : {}) },
        ReturnValues: 'ALL_NEW',
      }));
      return toRecord(out.Attributes);
    }

    return { add, list, get, readImage, claimComment, setComment };
  }

  // ---- セッション ----

  // セッションの項目への書き込み。条件に合わなければ null を返す。
  // 送信中の写真のトランザクションとぶつかったときは、少し待ってやり直す（NFR2）
  async function writeSession(command) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await ddb.send(command);
      } catch (err) {
        if (err?.name === 'ConditionalCheckFailedException') return null;
        if (err?.name !== 'TransactionConflictException' || attempt >= MAX_ATTEMPTS) throw err;
        await sleep(backoff());
      }
    }
  }

  // まだない番号のときだけ書く。書けたら true
  async function putSession({ id, ...fields }) {
    const out = await writeSession(new PutCommand({
      TableName: table,
      Item: { pk: SESSION_PK, sk: id, ...fields },
      ConditionExpression: 'attribute_not_exists(pk)',
    }));
    return out !== null;
  }

  // セッションを全部読む。セッション1がなければ、1回だけ作る（FR6）
  async function readSessions() {
    const items = await queryAll(SESSION_PK, 0);
    if (items.some((item) => item.sk === FIRST_SESSION_ID)) return items.map(toSession);
    await putSession(newFirstSession()); // 同時に作られていたら、そちらを使う
    return (await queryAll(SESSION_PK, 0)).map(toSession);
  }

  async function listSessions() {
    const sessions = await readSessions();
    // 写真は消えないので、数え上げが枚数と同じになる
    return Promise.all(sessions.map(async (session) => (
      { ...session, photos: (await readCounter(pksOf(session.id).counterPk)).n }
    )));
  }

  async function createSession({ name }) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const id = Math.max(...(await readSessions()).map((s) => s.id)) + 1;
      const session = newSession({ id, name, createdAt: now().toISOString() });
      if (await putSession(session)) return session;
      // 番号の取り合いに負けたら、少し待って読み直す
      if (attempt < MAX_ATTEMPTS) await sleep(backoff());
    }
    throw new Error(`セッションの番号を決められませんでした（${MAX_ATTEMPTS} 回とも取り合いになりました）`);
  }

  async function getSession(id) {
    if (!isSessionId(id)) return null;
    const item = await getItem(SESSION_PK, id);
    return item ? toSession(item) : null;
  }

  // status は DynamoDB の予約語なので、別名で書く。
  // すでにその状態なら書かずに、今の記録を返す（閉じた時刻を変えない）
  async function setSessionStatus(id, status) {
    if (!isSessionId(id)) return null;
    const isClosing = status === 'closed';
    const out = await writeSession(new UpdateCommand({
      TableName: table,
      Key: { pk: SESSION_PK, sk: id },
      UpdateExpression: isClosing ? 'SET #status = :status, closedAt = :now' : 'SET #status = :status REMOVE closedAt',
      ConditionExpression: 'attribute_exists(pk) AND #status <> :status',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':status': status, ...(isClosing ? { ':now': now().toISOString() } : {}) },
      ReturnValues: 'ALL_NEW',
    }));
    return out ? toSession(out.Attributes) : getSession(id);
  }

  async function renewSessionSecret(id) {
    if (!isSessionId(id)) return null;
    const out = await writeSession(new UpdateCommand({
      TableName: table,
      Key: { pk: SESSION_PK, sk: id },
      UpdateExpression: 'SET #secret = :secret',
      ConditionExpression: 'attribute_exists(pk)',
      ExpressionAttributeNames: { '#secret': 'secret' },
      ExpressionAttributeValues: { ':secret': newSecret() },
      ReturnValues: 'ALL_NEW',
    }));
    return out ? toSession(out.Attributes) : null;
  }

  return { listSessions, createSession, getSession, setSessionStatus, renewSessionSecret, photosOf };
}
