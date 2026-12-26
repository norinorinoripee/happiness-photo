import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanSessionName, newFirstSession, newSecret, parseSessionKey, sessionKey } from '../server/sessions.js';

test('NFR1: セッションの鍵は「番号-乱数32文字」で、作るたびに違う。読み取ると元に戻る', () => {
  const secrets = Array.from({ length: 100 }, newSecret);
  assert.equal(new Set(secrets).size, 100);
  for (const secret of secrets) assert.match(secret, /^[0-9a-f]{32}$/); // 128 ビット
  assert.deepEqual(parseSessionKey(sessionKey({ id: 12, secret: secrets[0] })), { id: 12, secret: secrets[0] });
});

test('NFR1: 形の違う鍵は読まない（番号の先頭の 0、10桁の番号、長さ違い、大文字、前後の文字）', () => {
  const secret = '0123456789abcdef'.repeat(2);
  assert.deepEqual(parseSessionKey(`999999999-${secret}`), { id: 999999999, secret });
  for (const key of [
    `0-${secret}`, `01-${secret}`, `1000000000-${secret}`, `-1-${secret}`, `1.5-${secret}`, `1-${secret}0`, `1-${secret.slice(1)}`,
    `1-${secret.toUpperCase()}`, ` 1-${secret}`, `1-${secret}\n`, `1${secret}`, secret, '', undefined, 1,
  ]) assert.equal(parseSessionKey(key), null, String(key));
});

test('FR2: 名前は前後の空白を除いて1〜30文字。制御文字は使えない', () => {
  assert.equal(cleanSessionName('　姉テスト \n'), '姉テスト');
  assert.equal(cleanSessionName('🎍'.repeat(30)), '🎍'.repeat(30));
  for (const name of ['', '  　', 'あ'.repeat(31), 'あ\nい', 'あ\u0000い', undefined, null, 5, ['姉']]) {
    assert.equal(cleanSessionName(name), null, JSON.stringify(name));
  }
});

test('FR6: 前からある写真のセッションは、作った時刻を持たない', () => {
  const { secret, ...first } = newFirstSession();
  assert.equal(secret.length, 32);
  assert.deepEqual(first, { id: 1, name: 'これまでのテスト', status: 'open' });
});
