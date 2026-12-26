// 撮影ページ（FR1、FR1.1、FR2、FR2.1、FR3、NFR1、NFR2）
// 流れ: お題を見て撮影 → 長い辺 1280px に縮める → 顔を判定 → 点数の発表とサーバーへの送信を同時に始める
//       → 両方終わったら、履歴の先頭に足して次のお題に変える
//       → 送り終えたらサーバーに AI のひとことを頼み、できたら発表のあとに出す（撮影は待たせない）
// お題、履歴、ひとことは、どこで失敗しても撮影・点数・送信を止めない（safely で囲む）。
// セッションが閉じたら、撮るボタンを隠して知らせ、また開くのを待つ。送れていない写真は残す（FR4.1、FR4.2）。
import { happinessScore } from './scoring.js';
import { pickTier } from './glow.js';
import { createEffects, prefersReducedMotion } from './effects.js';
import { createTopicPicker } from './topics.js';
import { createHistory } from './history.js';
import { commentParts } from './comments.js';
import { createOutbox } from './outbox.js';
import { createCrashGuard, isAndroidInAppBrowser } from './device.js';

const MAX_SIDE = 1280;
const JPEG_QUALITY = 0.85;
const COMMENT_TIMEOUT_MS = 14000; // ひとことを待つ長さの上限（サーバーは11秒で AI を打ち切る）
const FACE_API_URL = '/vendor/face-api/dist/face-api.esm.js';
const MODEL_URL = '/vendor/face-api/model';
const DECORATION_WATCH_MS = 8000; // 発表のあと、ページが落ちないかを見ている長さ（いちばん長い飾りより長く）
const REOPEN_POLL_MS = 10000; // 閉じている間に、また開いたかを聞く間隔
const CLOSED_TEXT = 'この セッションは おわったよ。しゃしんは みられるよ';
const CLOSED_UNSENT_TEXT = 'この セッションは おわったよ。さっきの しゃしんは まだ おくれて いないよ';
const GONE_TEXT = 'この QR は もう つかえないよ。あたらしい QR を よんでね';

// URL からセッションの鍵とチームを決める（チームを選ぶ操作はない）
const match = location.pathname.match(/^\/e\/([^/]+)\/team\/(\d+)\/?$/);
const key = match ? match[1] : '';
const team = match ? Number(match[2]) : NaN;
const apiBase = `/api/e/${key}`;

const el = {
  sessionName: document.getElementById('session-name'), // 古い team.html にはない
  teamName: document.getElementById('team-name'),
  browserHint: document.getElementById('browser-hint'), // 古い team.html にはない
  result: document.getElementById('result'),
  frame: document.getElementById('result-frame'),
  photo: document.getElementById('result-photo'),
  score: document.getElementById('result-score'),
  tier: document.getElementById('result-tier'),
  comment: document.getElementById('result-comment'),
  commentClear: document.getElementById('result-comment-clear'),
  commentText: document.getElementById('result-comment-text'),
  message: document.getElementById('message'),
  capture: document.getElementById('capture-button'),
  retrySend: document.getElementById('retry-send-button'),
  reload: document.getElementById('reload-button'),
  input: document.getElementById('camera-input'),
  topicCard: document.getElementById('topic-card'),
  topic: document.getElementById('topic'),
  topicNext: document.getElementById('topic-next-button'),
  history: document.getElementById('history'),
  historyMessage: document.getElementById('history-message'),
  historyList: document.getElementById('history-list'),
  historyMore: document.getElementById('history-more-button'),
};

let config = null; // { teams, tiers, topics, comments }
let faceapi = null;
let modelPromise = null;
const outbox = createOutbox((shot) => send(shot.payload)); // まだ送れていない写真 { payload: { team, score, image, topic? }, revealed }
let busy = false;
let topicPicker = null; // 設定を読むまでは null
let shotTopic = ''; // 撮影ボタンを押したときに出ていたお題
let revealing = Promise.resolve(); // いちばん新しい点数の発表が終わると解決する
let shownShot = null; // 結果の場所に出ている写真（outbox に入れたもの）。次の写真を選んだら null
let history = null;
let phase = 'open'; // 'open' か 'closed'（セッションが閉じている）か 'gone'（URL が使えない）
let isWatching = false; // また開くのを待って、サーバーに聞いているか
const effects = createEffects();
// 撮影の途中でページが落ちた端末では、飾りと光の動きをやめて軽くする（FR3.1）
const crashGuard = createCrashGuard(() => sessionStorage);
let watchTimer = 0;
let watchNo = 0; // いちばん新しい撮影の番号

function say(text, kind = 'info') {
  el.message.textContent = text;
  el.message.dataset.kind = kind;
}

function setBusy(value) {
  busy = value;
  el.capture.disabled = value;
  el.retrySend.disabled = value;
}

// お題や履歴やひとことの処理を囲む。失敗しても記録だけして、撮影と送信を続ける（NFR1）
function safely(what, fn) {
  try {
    fn();
  } catch (err) {
    console.error(`${what}に失敗:`, err);
  }
}

// ---- セッションの状態（FR4.1、FR4.2、FR5、FR7） ----

// 状態に合わせて、撮るボタン・お題・送り直しのボタンを出す・隠す
function setPhase(value) {
  phase = value;
  el.capture.hidden = phase !== 'open';
  showBrowserHint();
  if (el.topicCard) showTopic();
  el.retrySend.hidden = outbox.size === 0 || phase === 'gone';
}

// アプリの中のブラウザではカメラが開かないことがあるので、開き直し方を出す（FR2）
function showBrowserHint() {
  if (el.browserHint) el.browserHint.hidden = phase !== 'open' || !isAndroidInAppBrowser(navigator.userAgent);
}

function showClosed() {
  setPhase('closed');
  // 10秒ごとに呼ばれるので、もう出ている知らせは書き直さない（読み上げをくり返さない）
  const text = outbox.size > 0 ? CLOSED_UNSENT_TEXT : CLOSED_TEXT;
  if (el.message.textContent !== text) say(text);
  watchReopen();
}

function showGone() {
  setPhase('gone');
  say(GONE_TEXT, 'error');
}

function reopen() {
  setPhase('open');
  if (outbox.size > 0) say('また はじまったよ！ 「もういちど おくる」を おしてね。', 'success');
  else say('また はじまったよ！ 「しゃしんを とる」を おしてね。', 'success');
  loadModels().catch(showModelError);
}

async function checkReopened() {
  try {
    const res = await fetch(`${apiBase}/config`, { cache: 'no-store', signal: AbortSignal.timeout(REOPEN_POLL_MS) });
    if (!res.ok) throw failedResponse(res, `config ${res.status}`);
    const { session } = await res.json();
    if (busy || phase !== 'closed') return; // 撮影や送信の途中なら、次の回に見る
    if (session?.status === 'closed') showClosed();
    else reopen();
  } catch (err) {
    console.error('また開いたかを聞けませんでした:', err);
    if (err.status === 404 && !busy) showGone();
  }
}

// 閉じている間だけ、くり返し聞く。写真は端末のメモリだけにあるので、読み込み直さなくても戻れるようにする
async function watchReopen() {
  if (isWatching) return;
  isWatching = true;
  while (phase === 'closed') {
    await new Promise((resolve) => setTimeout(resolve, REOPEN_POLL_MS));
    if (phase === 'closed') await checkReopened();
  }
  isWatching = false;
}

// サーバーに断られたときのエラー。status と code で理由を見分ける
function failedResponse(res, message, code) {
  return Object.assign(new Error(message), { status: res.status, code });
}

// 古いサーバーの返事には session がないので、開いているとみなし、名前は出さない
function applySession(session) {
  if (el.sessionName) {
    el.sessionName.textContent = session?.name ?? '';
    el.sessionName.hidden = !session?.name;
  }
  if (session?.status === 'closed') showClosed();
}

// ---- お題（FR1〜FR1.3） ----

function showTopic() {
  const text = topicPicker ? topicPicker.current : '';
  el.topic.textContent = text;
  el.topicCard.hidden = text === '' || phase !== 'open';
}

// 配っている途中は、新しい JS が古い team.html で動くことがある。札や履歴の場所がなければ、出さずに続ける
function setUpTopics(topics) {
  if (!el.topicCard) return;
  topicPicker = createTopicPicker(topics);
  showTopic();
}

function nextTopic() {
  if (!topicPicker) return;
  topicPicker.next();
  showTopic();
}

// 送り終えた写真のお題が、まだ画面に出ているときだけ次へ進める。
// 途中で「べつの おだい」を押していたり、同じお題で次を撮っていたりしても、二重には進まない。
function finishTopic(topic) {
  if (topic && topicPicker && topicPicker.current === topic) nextTopic();
}

// ---- 履歴（FR3〜FR3.3） ----

function photoUrl(photo) {
  return `${apiBase}/photos/${photo.id}.jpg`;
}

async function fetchPhotos() {
  if (!config) throw new Error('設定をまだ読めていない');
  const res = await fetch(`${apiBase}/photos?after=0`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`photos ${res.status}`);
  const { photos } = await res.json();
  // 送ったばかりの写真が一覧に入っていても、発表の前に点数を見せない（FR3.2）
  await revealing;
  return photos;
}

function setUpHistory() {
  if (!el.history) return;
  el.history.hidden = false;
  history = createHistory({
    listEl: el.historyList,
    moreButton: el.historyMore,
    messageEl: el.historyMessage,
    team,
    fetchPhotos,
    photoUrl,
    colorOf: (photo) => pickTier(photo.score, config ? config.tiers : [])?.color || '#ffffff',
  });
}

function loadHistory() {
  if (history) history.load();
}

// 発表と送信が両方終わったあとの片づけ。送信の結果の表示は待たせない
async function finishShot({ payload, revealed }, photo) {
  await revealed;
  safely('履歴に足すこと', () => history && history.add({ ...photo, localImage: payload.image }));
  safely('次のお題に変えること', () => finishTopic(payload.topic));
}

// ---- ひとこと（FR1.1、FR2、NFR1、NFR2） ----

function hideComment() {
  if (!el.comment) return;
  el.comment.hidden = true;
  el.result.classList.remove('has-comment');
}

// 点数の下に出す。古い team.html で場所がないときと、出すものがないときは何もしない
function showComment(photo) {
  const { text, clear } = commentParts(photo);
  if (!el.comment || !(text || clear)) return;
  el.comment.hidden = false;
  el.result.classList.add('has-comment');
  el.commentClear.textContent = clear;
  el.commentText.textContent = text;
  // 送れた知らせは役目を終えたので、ひとことに場所をゆずる。送れていない知らせは残す
  if (el.message.dataset.kind === 'success') say('');
}

// 送り終えた写真のひとことをサーバーに頼み、できたら出す。待っている間も次の写真を撮れる。
// shotFinished は finishShot の戻り値。発表が終わり、履歴に足したあとで解決する。
// 失敗しても記録だけして、画面には何も出さない
async function askComment(shot, photo, shotFinished) {
  if (!config?.comments || !photo) return;
  try {
    const res = await fetch(`${apiBase}/photos/${photo.id}/comment`, {
      method: 'POST',
      signal: AbortSignal.timeout(COMMENT_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`comment ${res.status}`);
    const { photo: updated } = await res.json();
    await shotFinished;
    // 次の写真を選んだあとに届いたひとことは、履歴にだけ足す
    if (shownShot === shot) showComment(updated);
    if (history) history.update(updated);
  } catch (err) {
    console.error('ひとことを出せませんでした:', err);
  }
}

async function loadConfig() {
  const res = await fetch(`${apiBase}/config`, { cache: 'no-store' });
  if (!res.ok) throw failedResponse(res, `config ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data.tiers) || !Array.isArray(data.teams)) throw new Error('config の形が正しくない');
  config = data;
  const me = config.teams.find((t) => t.id === team);
  el.teamName.textContent = me ? `${me.name} の しあわせフォト` : 'しあわせフォト';
  document.title = me ? `${me.name} しあわせフォト` : 'しあわせフォト';
  safely('お題の表示', () => setUpTopics(config.topics));
  applySession(config.session);
}

// モデルの読み込み。失敗したら次の撮影でもう一度ためす。
function loadModels() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const mod = await import(FACE_API_URL);
      const api = mod.default && mod.default.nets ? mod.default : mod;
      // 使い終わった GPU のメモリをすぐ返す。既定では、1枚調べると 400MB あまりを持ち続ける（FR3）
      safely('AI のメモリの設定', () => {
        const flags = api.tf.env();
        flags.set('WEBGL_DELETE_TEXTURE_THRESHOLD', 0);
        // 前に落ちた端末では、調べている間のメモリも半分にする（点数の差は 1点ほどまで）
        if (crashGuard.isLite) flags.set('WEBGL_FORCE_F16_TEXTURES', true);
      });
      await api.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
      await api.nets.faceExpressionNet.loadFromUri(MODEL_URL);
      faceapi = api;
      return api;
    })().catch((err) => {
      modelPromise = null;
      throw err;
    });
  }
  return modelPromise;
}

function showModelError(err) {
  console.error('モデルの読み込みに失敗:', err);
  say('AI の じゅんびが できなかったよ。「ページを よみこみなおす」を おしてね。', 'error');
  el.reload.hidden = false;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('画像を読めませんでした'));
    };
    img.src = url;
  });
}

function shrink(img) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.onload = img.onerror = null;
  img.removeAttribute('src'); // 元の大きな写真は、もう使わない
  return canvas;
}

async function detectFaces(canvas) {
  const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 608, scoreThreshold: 0.4 });
  const results = await faceapi.detectAllFaces(canvas, options).withFaceExpressions();
  return results.map((r) => ({ happy: r.expressions.happy }));
}

// 光を消して、点数が決まるのを待つ見た目にする
function resetGlow(frame) {
  for (const c of [...frame.classList]) if (c.startsWith('glow-level-')) frame.classList.remove(c);
  frame.classList.add('glow-wait');
}

function applyGlow(frame, tier) {
  resetGlow(frame);
  void frame.offsetWidth; // 同じ段階が続いても、光の動きを最初から始める
  frame.classList.remove('glow-wait');
  const level = tier ? Number(tier.level) || 0 : 0;
  frame.classList.add(`glow-level-${level}`);
  frame.classList.toggle('glow-still', crashGuard.isLite);
  frame.style.setProperty('--glow-color', tier && tier.color ? tier.color : 'transparent');
}

// 写真と点数を画面の中に入れる。写真の高さが決まってから動かす。
async function scrollToResult() {
  try {
    await el.photo.decode();
  } catch {
    // 写真の用意を待てなくても、そのまま動かす
  }
  try {
    el.result.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  } catch (err) {
    console.error('結果の場所へ動けませんでした:', err);
  }
}

// 発表の終わりは待たない（送信はすぐ始まる）。戻り値は、発表が終わると解決する Promise
function showResult(imageUrl, score) {
  const tier = pickTier(score, config ? config.tiers : []);
  el.photo.src = imageUrl;
  el.tier.textContent = '';
  resetGlow(el.frame);
  el.result.hidden = false;
  scrollToResult();
  return effects.reveal({
    scoreEl: el.score,
    captionEl: el.tier,
    score,
    level: tier ? tier.level : 0,
    ...(crashGuard.isLite ? { decorationMs: 0 } : {}),
    onReveal: () => {
      el.tier.textContent = tier ? tier.label : '';
      applyGlow(el.frame, tier);
    },
  });
}

function hideResult() {
  effects.stop();
  el.result.hidden = true;
  el.photo.removeAttribute('src');
}

async function send(payload) {
  const res = await fetch(`${apiBase}/photos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let reason = `HTTP ${res.status}`;
    let code;
    try {
      const body = await res.json();
      if (body && body.error) reason = body.error;
      code = body?.code;
    } catch {
      // 本文が JSON でなくても、状態コードで知らせる
    }
    throw failedResponse(res, reason, code);
  }
  return res.json();
}

async function trySend() {
  if (outbox.size === 0) return;
  setBusy(true);
  say('おばあちゃんの がめんに おくっているよ…');
  try {
    let lastError = null;
    const left = await outbox.flush({
      onSent: (shot, result) => {
        setPhase('open'); // 送れたので、また開いている
        askComment(shot, result?.photo, finishShot(shot, result?.photo));
      },
      onError: (err) => {
        console.error('送信に失敗:', err);
        lastError = err;
      },
    });
    el.retrySend.hidden = left === 0;
    if (lastError?.code === 'closed') showClosed();
    else if (lastError?.status === 404) showGone();
    else if (left === 0) say('おくったよ！ つぎも とってね。', 'success');
    else say(`${left > 1 ? `${left}まい ` : ''}おくれなかったよ。「もういちど おくる」を おしてね。`, 'error');
  } finally {
    setBusy(false);
  }
}

// 点数の発表と飾りが終わるまで、ページが落ちないかを見ておく
async function watchShot(shot) {
  const no = ++watchNo;
  clearTimeout(watchTimer);
  crashGuard.begin();
  try {
    await shot;
    await revealing;
  } finally {
    // 次の撮影が始まっていたら、印はその撮影が消す
    if (no === watchNo) watchTimer = setTimeout(crashGuard.end, DECORATION_WATCH_MS);
  }
}

async function handleFile(file, topic) {
  effects.stop(); // 前の写真の夜空や花火を残さない
  shownShot = null;
  safely('前のひとことを消すこと', hideComment);
  setBusy(true);
  try {
    if (!config) {
      say('じゅんび ちゅう…');
      await loadConfig();
    }
    say('AI を じゅんび しているよ…');
    try {
      await loadModels();
    } catch (err) {
      showModelError(err);
      return;
    }
    el.reload.hidden = true;

    say('しあわせどを しらべているよ…');
    const img = await loadImage(file);
    const canvas = shrink(img);
    const faces = await detectFaces(canvas);
    const score = happinessScore(faces);
    if (score === null) {
      hideResult();
      say('かおが みつからなかったよ。もういちど とってね。', 'warn');
      return;
    }
    const image = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    canvas.width = canvas.height = 0; // 絵のメモリを返す
    revealing = showResult(image, score);
    // 前に送れなかった写真も残し、一緒に送り直す
    shownShot = { payload: { team, score, image, ...(topic ? { topic } : {}) }, revealed: revealing };
    outbox.add(shownShot);
  } catch (err) {
    console.error('撮影の処理に失敗:', err);
    hideResult(); // 前の写真の点数を、今の写真の点数と思わせない
    if (err.status === 404) showGone();
    else say('うまく いかなかったよ。もういちど とってね。', 'error');
    return;
  } finally {
    setBusy(false);
    el.input.value = '';
  }
  await trySend();
}

el.capture.addEventListener('click', () => {
  if (busy) return;
  shotTopic = topicPicker ? topicPicker.current : '';
  el.input.click();
});

el.topicNext?.addEventListener('click', () => safely('べつの お題に変えること', nextTopic));

el.input.addEventListener('change', () => {
  const file = el.input.files && el.input.files[0];
  if (file) watchShot(handleFile(file, shotTopic));
});

el.retrySend.addEventListener('click', () => {
  if (!busy) trySend();
});

el.reload.addEventListener('click', () => location.reload());

// 自分で読み込み直したり閉じたりしたときは、落ちたと数えない
addEventListener('pagehide', crashGuard.end);

async function start() {
  if (!match) {
    say('この ページの URL が ちがうみたい。QR コードを よみこみなおしてね。', 'error');
    return;
  }
  safely('ブラウザの案内', showBrowserHint);
  safely('履歴の用意', setUpHistory);
  try {
    await loadConfig();
  } catch (err) {
    console.error('設定の読み込みに失敗:', err);
    if (err.status === 404) showGone();
    else say('つながらなかったよ。しゃしんを とると もういちど ためすよ。', 'error');
    el.capture.disabled = false;
    safely('履歴の読み込み', loadHistory); // 読めないことを出し、次に送れたときに取り直す
    return;
  }
  el.capture.disabled = false;
  if (phase === 'closed') {
    // 閉じている間は撮れないので、AI は、また開いたときに用意する。写真は見られる
    safely('履歴の読み込み', loadHistory);
    return;
  }
  say('AI を じゅんび しているよ… すこし まってね。');
  try {
    await loadModels();
    say('じゅんび できたよ！ 「しゃしんを とる」を おしてね。', 'success');
  } catch (err) {
    showModelError(err);
  }
  // AI の読み込みと回線を取り合わないように、履歴はそのあとで読む
  safely('履歴の読み込み', loadHistory);
}

start();
