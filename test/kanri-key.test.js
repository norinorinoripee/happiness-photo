import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminKeyFrom } from '../public/js/kanri-key.js';

const KEY = 'test-key_0123456789ABC';

test('FR1.1: 鍵そのものと、前後に空白が付いた鍵を受け付ける', () => {
  assert.equal(adminKeyFrom(KEY), KEY);
  assert.equal(adminKeyFrom(`  ${KEY}\n`), KEY);
  assert.equal(adminKeyFrom('a'.repeat(16)), 'a'.repeat(16));
});

test('FR1.1: 今までの URL を貼ると、中の鍵だけを取り出す', () => {
  for (const url of [
    `https://photo.example.test/e/${KEY}/qr`,
    ` https://photo.example.test/e/${KEY}/team/1?x=1 `,
    `http://localhost:3000/e/${KEY}/board#top`,
    `https://photo.example.test/e/${KEY}`,
    `/e/${KEY}/qr`,
  ]) assert.equal(adminKeyFrom(url), KEY, url);
});

test('FR1.1: 鍵の形でないもの（短い、使えない文字、鍵のない URL、空）は null', () => {
  for (const text of ['', '   ', 'a'.repeat(15), `${KEY}!`, `${KEY} ${KEY}`, 'かぎ'.repeat(10), 'https://photo.example.test/kanri', 'https://photo.example.test/e/short/qr', null, undefined]) {
    assert.equal(adminKeyFrom(text), null, String(text));
  }
});
