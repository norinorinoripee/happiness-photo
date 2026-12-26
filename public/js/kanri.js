// 管理の画面（FR1〜FR2、FR4、FR4.2、FR5、NFR1、NFR4）
// 管理の鍵を入れると、セッションの一覧を出す。鍵は x-admin-key ヘッダーで送り、URL には入れない。
// 使うのは大人だけなので、この画面の言葉は漢字を使う。
import { adminKeyFrom } from './kanri-key.js';

const STORAGE_KEY = 'happiness-photo-admin-key';
const TIMEOUT_MS = 20000;
const OFFLINE_TEXT = 'つながりませんでした。ページを読み込み直して、一覧を確かめてください。';

const el = {
  message: document.getElementById('kanri-message'),
  keyForm: document.getElementById('key-form'),
  keyInput: document.getElementById('key-input'),
  manage: document.getElementById('manage'),
  createForm: document.getElementById('create-form'),
  nameInput: document.getElementById('name-input'),
  list: document.getElementById('session-list'),
  forget: document.getElementById('forget-button'),
};

let adminKey = null; // 確かめる前の鍵も入る。一覧を読めたら端末に覚える
let busy = false;

function say(text, kind = 'info') {
  el.message.textContent = text;
  el.message.dataset.kind = kind;
}

// ---- 鍵を覚える・忘れる（FR1.1）。localStorage が使えない設定でも、開いている間は使える ----

function storage(what, fn) {
  try {
    return fn(localStorage);
  } catch (err) {
    console.error(`${what}ませんでした:`, err);
    return null;
  }
}

const rememberKey = () => storage('鍵を覚えられ', (s) => s.setItem(STORAGE_KEY, adminKey));
const recallKey = () => storage('覚えた鍵を読め', (s) => s.getItem(STORAGE_KEY));

function forgetKey() {
  adminKey = null;
  storage('鍵を消せ', (s) => s.removeItem(STORAGE_KEY));
  el.manage.hidden = true;
  el.list.replaceChildren();
  el.keyForm.hidden = false;
  el.keyInput.value = '';
}

// ---- 通信 ----

// サーバーに断られたとき（status あり）と、つながらなかったとき（status なし）のエラー
class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function callApi(path, { method = 'GET', body } = {}) {
  let res;
  let json;
  try {
    res = await fetch(`/api/kanri/${path}`, {
      method,
      cache: 'no-store',
      headers: { 'x-admin-key': adminKey, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    json = await res.json().catch((err) => {
      if (res.ok) throw err;
      return null; // 404 の本文は JSON ではない
    });
  } catch (err) {
    console.error('通信に失敗:', err);
    throw new ApiError(OFFLINE_TEXT);
  }
  if (!res.ok) throw new ApiError(json?.error || `うまくいきませんでした（${res.status}）`, res.status);
  return json;
}

// ---- 一覧 ----

function dateText(iso) {
  const date = new Date(iso);
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${date.getMonth() + 1}月${date.getDate()}日 ${date.getHours()}:${minutes}`;
}

function detailText({ photos, createdAt, closedAt }) {
  return [
    `${photos}枚`,
    createdAt ? `${dateText(createdAt)} に作成` : '今ある写真',
    ...(closedAt ? [`${dateText(closedAt)} に閉じた`] : []),
  ].join('・');
}

function textElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function createLink(text, url) {
  const link = textElement('a', 'kanri-button', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

function createButton(text, className, onClick) {
  const button = textElement('button', `kanri-button ${className}`.trim(), text);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

async function copyUrl({ name, qrUrl }) {
  try {
    await navigator.clipboard.writeText(qrUrl);
    say(`「${name}」の QR ページの URL をコピーしました。`, 'success');
  } catch (err) {
    // http で開いたときや、許可がないときはコピーできない
    console.error('コピーできませんでした:', err);
    prompt('この URL をコピーしてください', qrUrl);
  }
}

// 確認に「はい」と答えたら操作し、一覧を読み直す
function changeSession({ id, name }, action, question, doneText) {
  if (question && !confirm(question)) return;
  run(async () => {
    await callApi(`sessions/${id}/${action}`, { method: 'POST' });
    await loadSessions();
    say(`「${name}」${doneText}`, 'success');
  });
}

const closeSession = (session) => changeSession(session, 'close',
  `「${session.name}」を閉じますか？\n新しい写真は送れなくなります。今ある写真は見られます。あとで、また開けます。`, 'を閉じました。');
const reopenSession = (session) => changeSession(session, 'reopen', '', 'をまた開きました。');
const renewUrl = (session) => changeSession(session, 'renew-url',
  `「${session.name}」の URL を作り直しますか？\n前の URL と QR は使えなくなります。開いている画面は使えなくなり、まだ送れていない写真は送れません。`,
  'の URL を作り直しました。新しい QR を配ってください。');

function createItem(session) {
  const isClosed = session.status === 'closed';
  const li = document.createElement('li');
  li.className = isClosed ? 'kanri-item is-closed' : 'kanri-item';
  li.setAttribute('data-testid', 'session-item');

  const title = document.createElement('h2');
  title.append(
    textElement('span', 'kanri-name', session.name),
    textElement('span', 'kanri-status', isClosed ? '閉じた・見るだけ' : 'ひらいている'),
  );
  const actions = document.createElement('div');
  actions.className = 'kanri-actions';
  actions.append(
    createLink('QR を開く', session.qrUrl),
    createLink('中央端末', session.boardUrl),
    createButton('URL をコピー', '', () => copyUrl(session)),
    createButton('URL を作り直す', 'is-quiet', () => renewUrl(session)),
    isClosed
      ? createButton('また開く', 'is-quiet', () => reopenSession(session))
      : createButton('閉じる', 'is-quiet', () => closeSession(session)),
  );
  li.append(title, textElement('p', 'kanri-detail', detailText(session)), actions);
  return li;
}

// 一覧を読んで出す。鍵が違うとき（404）は、覚えた鍵を消して聞き直す。
async function loadSessions() {
  let sessions;
  try {
    ({ sessions } = await callApi('sessions'));
  } catch (err) {
    if (err.status !== 404) throw err;
    forgetKey();
    throw new ApiError('この鍵では開けませんでした。管理の鍵を入れてください。', 404);
  }
  rememberKey();
  el.keyForm.hidden = true;
  el.keyInput.value = '';
  el.manage.hidden = false;
  // 新しいものを上に出す
  el.list.replaceChildren(...sessions.reverse().map(createItem));
}

// ---- 操作 ----

function setBusy(value) {
  busy = value;
  for (const button of document.querySelectorAll('button')) button.disabled = value;
}

// 1つずつ動かし、終わるまでボタンを押せなくする（二重に作らない）。失敗は画面に出す
async function run(task) {
  if (busy) return;
  setBusy(true);
  say('通信しています…');
  try {
    await task();
  } catch (taskErr) {
    let err = taskErr;
    // 操作が 404 なら、鍵が替わったことがある。一覧を読み直し、鍵が違えば聞き直す
    if (err.status === 404 && adminKey) err = await loadSessions().then(() => taskErr, (listErr) => listErr);
    if (!(err instanceof ApiError)) console.error('操作に失敗:', err);
    say(err instanceof ApiError ? err.message : 'うまくいきませんでした。ページを読み込み直してください。', 'error');
  } finally {
    setBusy(false);
  }
}

el.keyForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (busy) return;
  const key = adminKeyFrom(el.keyInput.value);
  if (!key) {
    say('鍵の形が正しくありません。16文字以上の鍵か、今までの URL を入れてください。', 'error');
    return;
  }
  adminKey = key;
  run(async () => {
    await loadSessions();
    say('');
  });
});

el.createForm.addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    const { session } = await callApi('sessions', { method: 'POST', body: { name: el.nameInput.value } });
    el.nameInput.value = '';
    await loadSessions();
    say(`「${session.name}」を作りました。`, 'success');
  });
});

el.forget.addEventListener('click', () => {
  forgetKey();
  say('この端末から鍵を消しました。');
});

adminKey = adminKeyFrom(recallKey());
if (adminKey) {
  run(async () => {
    await loadSessions();
    say('');
  });
} else {
  el.keyForm.hidden = false;
}
