// テスト用の AWS の差し替え（メモリの上で動く。AWS にもネットワークにもつながない。NFR5.2）
// どれも本物のクライアントと同じく send(command) を持つ。
import { GetParameterCommand } from '@aws-sdk/client-ssm';
import { GetCommand } from '@aws-sdk/lib-dynamodb';

export const TEST_KEY = 'test-key-0123456789abcdef';

function awsError(name, message) {
  const err = new Error(message);
  err.name = name;
  return err;
}

// 「次の N 回は失敗する」設定
function makeFailures() {
  const queue = [];
  return {
    failNext(times, makeError) {
      for (let i = 0; i < times; i++) queue.push(makeError);
    },
    take() {
      const make = queue.shift();
      return make ? make() : null;
    },
  };
}

// SSM：GetParameterCommand に決めた値を返すか、決めたエラーを投げる
export function createMockSsm({ parameters = {} } = {}) {
  const failures = makeFailures();
  const calls = [];
  return {
    calls,
    failNext: failures.failNext,
    async send(command) {
      calls.push(command);
      await Promise.resolve();
      if (!(command instanceof GetParameterCommand)) {
        throw new Error(`SSM の差し替え: 知らないコマンド ${command.constructor.name}`);
      }
      const failure = failures.take();
      if (failure) throw failure;
      const name = command.input.Name;
      if (!Object.hasOwn(parameters, name)) {
        throw awsError('ParameterNotFound', `パラメータがありません: ${name}`);
      }
      return { Parameter: { Name: name, Type: 'SecureString', Value: parameters[name] } };
    },
  };
}

// DynamoDB（@aws-sdk/lib-dynamodb の形）：項目を pk と sk で持つ
export function createMockDynamo() {
  const failures = makeFailures();
  const items = new Map();
  const calls = [];
  const keyOf = (key) => `${key.pk}#${key.sk}`;
  return {
    calls,
    items,
    failNext: failures.failNext,
    async send(command) {
      calls.push(command);
      await Promise.resolve();
      const failure = failures.take();
      if (failure) throw failure;
      if (command instanceof GetCommand) {
        const item = items.get(keyOf(command.input.Key));
        return { Item: item ? structuredClone(item) : undefined };
      }
      throw new Error(`DynamoDB の差し替え: 知らないコマンド ${command.constructor.name}`);
    },
  };
}

export { awsError, makeFailures };
