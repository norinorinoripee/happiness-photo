// 中央端末ページ（FR4、FR4.1、NFR1、NFR2）
// 3秒ごとに新しい写真を問い合わせ、1枚ずつ大きく出してから一覧の先頭に足す。操作はいらない。
// AI のひとことは写真より遅れてできるので、まだの写真も少しの間だけ問い合わせ直し、できたら足す。
import { pickTier } from './glow.js';
import { createBoardFeed } from './board-feed.js';
import { createEffects } from './effects.js';
import { bigShowExtraMs, commentElements, createCommentWaiter } from './comments.js';

const POLL_MS = 3000;
const PRELOAD_MS = 1000; // 大きく出す前に、写真の読み込みを待つ長さの上限
const LEAVE_MS = 300; // 大きな表示が消えていく長さ（app.css の board-show-leave と同じ）
const COUNT_RATE = 0.4; // 大きく出す時間のうち、点数の発表に使う割合

const match = location.pathname.match(/^\/e\/([^/]+)\/board\/?$/);
const key = match ? match[1] : '';
const apiBase = `/api/e/${key}`;

const list = document.getElementById('board-list');
const status = document.getElementById('board-status');
const sessionName = document.getElementById('session-name'); // 古い board.html にはない

let config = null; // { teams, tiers, comments }
let lastId = 0;
let count = 0; // 一覧に並べた枚数
let isLoaded = false; // 最初の一覧を受け取ったか
let isClosed = false; // セッションが閉じているか
let bigShow = null; // いま大きく出している写真 { id, showComment }
const known = new Map(); // 番号 → 受け取った写真。ひとことがあとから届いたら、ここの記録に足す
const captions = new Map(); // 番号 → 一覧の説明の要素
const waiter = createCommentWaiter();
const effects = createEffects();
const feed = createBoardFeed({ show: showBig, add: addToList });

function teamName(id) {
  const t = config && config.teams.find((x) => x.id === id);
  return t ? t.name : `チーム${id}`;
}

function photoUrl(photo) {
  return `${apiBase}/photos/${photo.id}.jpg`;
}

function tierOf(photo) {
  const tier = pickTier(photo.score, config ? config.tiers : []);
  return {
    level: tier ? Number(tier.level) || 0 : 0,
    label: tier && tier.label ? tier.label : '',
    color: tier && tier.color ? tier.color : 'transparent',
  };
}

function textElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

// お題は文字としてだけ出す。お題のない写真では何も足さない（FR1.3、NFR5）
function topicElements(tag, className, photo) {
  return photo.topic ? [textElement(tag, className, `おだい：${photo.topic}`)] : [];
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function renderItem(photo) {
  const tier = tierOf(photo);

  const li = document.createElement('li');
  li.className = 'board-item';
  li.setAttribute('data-testid', 'board-item');

  // 写真が増えても重くならないように、一覧の光は動かさない（glow-still）
  const frame = document.createElement('div');
  frame.className = `photo-frame glow glow-still glow-level-${tier.level}`;
  frame.style.setProperty('--glow-color', tier.color);
  const img = document.createElement('img');
  img.src = photoUrl(photo);
  img.alt = `${teamName(photo.team)} の しゃしん`;
  img.loading = 'lazy';
  frame.appendChild(img);

  const caption = document.createElement('p');
  caption.className = 'board-caption';
  caption.append(
    textElement('span', 'board-team', teamName(photo.team)),
    textElement('span', 'board-score', `${photo.score} てん`),
  );
  if (tier.label) caption.append(textElement('span', 'board-tier', tier.label));
  caption.append(...topicElements('span', 'board-topic', photo), ...commentElements('span', 'board', photo));
  captions.set(photo.id, caption);

  li.append(frame, caption);
  return li;
}

function updateStatus() {
  const total = count === 0 ? '' : `いままでの しゃしん: ${count} まい`;
  if (isClosed) status.textContent = total ? `おわりました（${total}）` : 'おわりました';
  else status.textContent = total || 'しゃしんを まっているよ…';
}

// 名前を出し、閉じているかを覚える（FR4.1、FR7）。古いサーバーの返事には session がないので、開いているとみなす
function applySession(session) {
  isClosed = session?.status === 'closed';
  if (!sessionName) return;
  sessionName.textContent = session?.name ?? '';
  sessionName.hidden = !session?.name;
}

function addToList(photo) {
  list.prepend(renderItem(photo));
  count += 1;
  // 通信できないことを知らせている間は、その文を残す
  if (status.dataset.kind !== 'warn') updateStatus();
}

// 大きな表示の部品を作る（FR2）。写真が読めなければ、名前と点数だけを出す。
function createBigView(photo) {
  const layer = document.createElement('div');
  // ひとことが出ても写真と点数が動かないように、はじめから場所を空けておく
  layer.className = config?.comments ? 'board-show with-comment' : 'board-show';
  layer.setAttribute('data-testid', 'board-show');
  layer.setAttribute('aria-hidden', 'true'); // 同じ内容がすぐ一覧に並ぶ

  const frame = document.createElement('div');
  frame.className = 'photo-frame glow glow-wait';
  const image = new Image();
  image.alt = '';
  const ready = new Promise((resolve) => {
    image.onload = () => {
      layer.style.setProperty('--photo-ratio', String(image.naturalWidth / image.naturalHeight));
      resolve();
    };
    image.onerror = () => {
      console.error(`写真を読めませんでした: ${photo.id}`);
      frame.hidden = true;
      resolve();
    };
  });
  image.src = photoUrl(photo);
  frame.append(image);

  const score = textElement('p', 'board-show-score', '0');
  const label = textElement('p', 'board-show-tier', '');
  const comment = document.createElement('div');
  comment.className = 'board-show-comment-area';
  const text = document.createElement('div');
  text.className = 'board-show-text';
  text.append(
    textElement('p', 'board-show-team', teamName(photo.team)),
    ...topicElements('p', 'board-show-topic', photo),
    score,
    textElement('p', 'board-show-unit', 'てん'),
    label,
    comment,
  );
  layer.append(frame, text);
  return { layer, frame, score, label, comment, ready };
}

// 新しい写真を ms の間だけ画面いっぱいに出し、スマホと同じ段階の演出をする（FR2、FR4.1）。
// ひとことは点数が決まってから出す。途中で届いたら、読めるように少しだけ延ばす（FR1.2）
async function showBig(photo, ms) {
  const tier = tierOf(photo);
  const view = createBigView(photo);
  await Promise.race([view.ready, wait(PRELOAD_MS)]);
  const startedAt = performance.now();
  let leaveAt = startedAt + ms - LEAVE_MS;
  let canShowComment = false; // 点数が決まってから、消え始めるまで

  function showComment() {
    if (!canShowComment) return;
    const elements = commentElements('p', 'board-show', photo);
    if (elements.length === 0) return;
    view.comment.replaceChildren(...elements);
    leaveAt += bigShowExtraMs({ ms, shownAtMs: performance.now() - startedAt, leaveMs: LEAVE_MS });
  }

  try {
    document.body.append(view.layer);
    bigShow = { id: photo.id, showComment };
    const countMs = ms * COUNT_RATE;
    effects.reveal({
      scoreEl: view.score,
      captionEl: view.label,
      score: photo.score,
      level: tier.level,
      countMs,
      decorationMs: ms - countMs - LEAVE_MS,
      host: view.layer,
      onReveal: () => {
        view.label.textContent = tier.label;
        view.frame.style.setProperty('--glow-color', tier.color);
        view.frame.classList.remove('glow-wait');
        view.frame.classList.add(`glow-level-${tier.level}`);
        canShowComment = true;
        showComment();
      },
    });
    // 待っている間に、ひとことが届いて延びることがある
    for (let left = leaveAt - performance.now(); left > 0; left = leaveAt - performance.now()) await wait(left);
    bigShow = null;
    view.layer.classList.add('is-leaving');
    await wait(LEAVE_MS);
  } finally {
    bigShow = null;
    effects.stop();
    view.layer.remove();
  }
}

function requireOk(res, what) {
  if (!res.ok) throw Object.assign(new Error(`${what} ${res.status}`), { status: res.status });
}

async function loadConfig() {
  const res = await fetch(`${apiBase}/config`, { cache: 'no-store' });
  requireOk(res, 'config');
  const data = await res.json();
  if (!Array.isArray(data.tiers) || !Array.isArray(data.teams)) throw new Error('config の形が正しくない');
  config = data;
}

// もう受け取った写真に、あとからできたひとことを足す（FR1.2）。
// 記録に足すので、これから大きく出すときや一覧に並ぶときにも出る
function receiveComment(photo, { comment, topicClear }) {
  if (!comment || photo.comment) return;
  Object.assign(photo, { comment, topicClear });
  waiter.done(photo.id);
  try {
    if (bigShow?.id === photo.id) bigShow.showComment();
    captions.get(photo.id)?.append(...commentElements('span', 'board', photo));
  } catch (err) {
    console.error('ひとことを出せませんでした:', err);
  }
}

// 受け取った写真を、はじめて見るものと、ひとことを待っていたものに分ける。
// はじめて見るものだけを feed に渡すので、二重に大きく出たり、2回並んだりしない
function receivePhotos(photos) {
  const fresh = [];
  for (const photo of photos) {
    lastId = Math.max(lastId, photo.id);
    const before = known.get(photo.id);
    if (before) {
      receiveComment(before, photo);
      continue;
    }
    known.set(photo.id, photo);
    fresh.push(photo);
    // 最初の一覧の写真は、前に撮ったものなので待たない（FR1.3）
    if (isLoaded && config.comments && !photo.comment) waiter.add(photo.id);
  }
  isLoaded = true;
  feed.receive(fresh);
}

async function poll() {
  try {
    if (!config) await loadConfig();
    const res = await fetch(`${apiBase}/photos?after=${waiter.after(lastId)}`, { cache: 'no-store' });
    requireOk(res, 'photos');
    const { photos, session } = await res.json();
    applySession(session);
    // 受け取った時点で進めるので、大きく出している間に同じ写真をもう一度出さない
    receivePhotos(photos);
    updateStatus();
    status.dataset.kind = 'info';
  } catch (err) {
    // 通信に失敗しても、次の問い合わせを続ける
    console.error('問い合わせに失敗:', err);
    status.textContent = err.status === 404
      ? 'この QR は もう つかえないよ。あたらしい QR を よんでね' // URL が作り直された（FR5）
      : 'つながるのを まっているよ…';
    status.dataset.kind = 'warn';
  } finally {
    setTimeout(poll, POLL_MS);
  }
}

if (match) {
  poll();
} else {
  status.textContent = 'この ページの URL が ちがうみたい。';
}
