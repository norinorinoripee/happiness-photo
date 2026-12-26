// セッションの決まり（FR2、FR6、NFR1）
// セッション = 写真、履歴、中央端末がひとまとまりになったもの。
// 記録: { id, name, secret, status, createdAt?, closedAt? }
//   status は 'open'（ひらいている）か 'closed'（閉じた・見るだけ）。closedAt は閉じているときだけ。
//   createdAt は、前からある写真のセッション（番号 1）にだけない。
import { randomBytes } from 'node:crypto';

// 前からある写真を入れるセッション（FR6）
export const FIRST_SESSION_ID = 1;
export const FIRST_SESSION_NAME = 'これまでのテスト';

const MAX_NAME_LENGTH = 30;
const KEY_PATTERN = /^([1-9]\d{0,8})-([0-9a-f]{32})$/;

// 閉じているセッションに写真を足そうとしたときのエラー（FR4、NFR2）
export class SessionClosedError extends Error {
  name = 'SessionClosedError';

  constructor() {
    super('このセッションは閉じています');
  }
}

// 128 ビットの乱数（NFR1）
export function newSecret() {
  return randomBytes(16).toString('hex');
}

// URL に入れるセッションの鍵: <番号>-<乱数32文字>
export function sessionKey({ id, secret }) {
  return `${id}-${secret}`;
}

// 鍵を番号と乱数に分ける。形が違えば null（記録を引く前に断る）
export function parseSessionKey(key) {
  const match = typeof key === 'string' ? key.match(KEY_PATTERN) : null;
  return match ? { id: Number(match[1]), secret: match[2] } : null;
}

// 番号として使える値か（鍵と同じく、9桁まで）
export function isSessionId(id) {
  return Number.isInteger(id) && id >= 1 && id <= 999999999;
}

// 前後の空白を除いた名前。1〜30文字でない・制御文字が入っているときは null
export function cleanSessionName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  const { length } = [...name];
  return length >= 1 && length <= MAX_NAME_LENGTH && !/\p{Cc}/u.test(name) ? name : null;
}

// 新しいセッションの記録
export function newSession({ id, name, createdAt }) {
  return { id, name, secret: newSecret(), status: 'open', ...(createdAt ? { createdAt } : {}) };
}

export function newFirstSession() {
  return newSession({ id: FIRST_SESSION_ID, name: FIRST_SESSION_NAME });
}
