import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCrashGuard, isAndroidInAppBrowser } from '../public/js/device.js';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SO-52D';
const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

test('カメラ FR2: Android のアプリの中のブラウザだけを見分ける', () => {
  const inApp = [
    `${ANDROID}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Line/14.21.0/IAB`,
    `${ANDROID}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36`,
    `${ANDROID}) ${CHROME} Line/14.21.0/IAB`,
    `${ANDROID}) ${CHROME} [FBAN/FB4A;FBAV/490.0]`,
    `${ANDROID}) ${CHROME} Instagram 360.0.0`,
  ];
  for (const ua of inApp) assert.equal(isAndroidInAppBrowser(ua), true, ua);
  const others = [
    `${ANDROID}) ${CHROME}`,
    `${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36`,
    'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.21.0',
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME}`,
    '',
  ];
  for (const ua of others) assert.equal(isAndroidInAppBrowser(ua), false, ua);
});

function fakeStorage() {
  const items = new Map();
  return {
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => { items.set(k, v); },
    removeItem: (k) => { items.delete(k); },
  };
}

test('落ちる FR3.1: 撮影の途中で消えたときだけ、次から軽くする。そのあとは軽いまま', () => {
  const storage = fakeStorage();
  const load = () => createCrashGuard(() => storage);
  assert.equal(load().isLite, false);

  const finished = load();
  finished.begin();
  finished.end();
  assert.equal(load().isLite, false, '終わった撮影は数えない');

  load().begin(); // end がないまま消えた
  assert.equal(load().isLite, true);
  assert.equal(load().isLite, true, '読み込み直しても軽いまま');
});

test('落ちる NFR1: 保存の場所を使えなくても、エラーを投げずにいつもの動きになる', (t) => {
  t.mock.method(console, 'error', () => {});
  const blocked = createCrashGuard(() => { throw new Error('SecurityError'); });
  assert.equal(blocked.isLite, false);
  assert.doesNotThrow(() => { blocked.begin(); blocked.end(); });
  const full = createCrashGuard(() => ({ ...fakeStorage(), setItem: () => { throw new Error('Quota'); } }));
  assert.doesNotThrow(() => { full.begin(); full.end(); });
});
