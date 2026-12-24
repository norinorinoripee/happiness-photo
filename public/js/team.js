// 撮影ページ（FR1、FR1.1、FR2、FR2.1、FR3、NFR1、NFR2）
// 流れ: 撮影 → 長い辺 1280px に縮める → 顔を判定 → 点数と光り方を表示 → サーバーへ送る
import { happinessScore } from './scoring.js';
import { pickTier } from './glow.js';
import { createEffects, prefersReducedMotion } from './effects.js';

const MAX_SIDE = 1280;
const JPEG_QUALITY = 0.85;
const FACE_API_URL = '/vendor/face-api/dist/face-api.esm.js';
const MODEL_URL = '/vendor/face-api/model';

// URL からイベントの鍵とチームを決める（チームを選ぶ操作はない）
const match = location.pathname.match(/^\/e\/([^/]+)\/team\/(\d+)\/?$/);
const key = match ? match[1] : '';
const team = match ? Number(match[2]) : NaN;
const apiBase = `/api/e/${key}`;

const el = {
  teamName: document.getElementById('team-name'),
  result: document.getElementById('result'),
  frame: document.getElementById('result-frame'),
  photo: document.getElementById('result-photo'),
  score: document.getElementById('result-score'),
  tier: document.getElementById('result-tier'),
  message: document.getElementById('message'),
  capture: document.getElementById('capture-button'),
  retrySend: document.getElementById('retry-send-button'),
  reload: document.getElementById('reload-button'),
  input: document.getElementById('camera-input'),
};

let config = null; // { teams, tiers }
let faceapi = null;
let modelPromise = null;
let pending = null; // 送れなかった写真 { team, score, image }
let busy = false;
const effects = createEffects();

function say(text, kind = 'info') {
  el.message.textContent = text;
  el.message.dataset.kind = kind;
}

function setBusy(value) {
  busy = value;
  el.capture.disabled = value;
  el.retrySend.disabled = value;
}

async function loadConfig() {
  const res = await fetch(`${apiBase}/config`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`config ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data.tiers) || !Array.isArray(data.teams)) throw new Error('config の形が正しくない');
  config = data;
  const me = config.teams.find((t) => t.id === team);
  el.teamName.textContent = me ? `${me.name} の しあわせフォト` : 'しあわせフォト';
  document.title = me ? `${me.name} しあわせフォト` : 'しあわせフォト';
}

// モデルの読み込み。失敗したら次の撮影でもう一度ためす。
function loadModels() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const mod = await import(FACE_API_URL);
      const api = mod.default && mod.default.nets ? mod.default : mod;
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

// 演出の終わりは待たない（送信はすぐ始まる）
function showResult(imageUrl, score) {
  const tier = pickTier(score, config ? config.tiers : []);
  el.photo.src = imageUrl;
  el.tier.textContent = '';
  resetGlow(el.frame);
  el.result.hidden = false;
  scrollToResult();
  effects.reveal({
    scoreEl: el.score,
    score,
    level: tier ? tier.level : 0,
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
    try {
      const body = await res.json();
      if (body && body.error) reason = body.error;
    } catch {
      // 本文が JSON でなくても、状態コードで知らせる
    }
    throw new Error(reason);
  }
  return res.json();
}

async function trySend() {
  if (!pending) return;
  setBusy(true);
  say('おばあちゃんの がめんに おくっているよ…');
  try {
    await send(pending);
    pending = null;
    el.retrySend.hidden = true;
    say('おくったよ！ つぎの しゃしんも とってね。', 'success');
  } catch (err) {
    console.error('送信に失敗:', err);
    el.retrySend.hidden = false;
    say('おくれなかったよ。「もう一度 おくる」を おしてね。', 'error');
  } finally {
    setBusy(false);
  }
}

async function handleFile(file) {
  effects.stop(); // 前の写真の夜空や花火を残さない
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
      say('顔が見つからなかったよ。もう一回撮ってね', 'warn');
      return;
    }
    const image = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    showResult(image, score);
    // 前に送れなかった写真は、新しい写真に置きかえる
    pending = { team, score, image };
    el.retrySend.hidden = true;
  } catch (err) {
    console.error('撮影の処理に失敗:', err);
    say('うまく いかなかったよ。もう一回 とってね。', 'error');
    return;
  } finally {
    setBusy(false);
    el.input.value = '';
  }
  await trySend();
}

el.capture.addEventListener('click', () => {
  if (busy) return;
  el.input.click();
});

el.input.addEventListener('change', () => {
  const file = el.input.files && el.input.files[0];
  if (file) handleFile(file);
});

el.retrySend.addEventListener('click', () => {
  if (!busy) trySend();
});

el.reload.addEventListener('click', () => location.reload());

async function start() {
  if (!match) {
    say('この ページの URL が ちがうみたい。QR コードを よみこみなおしてね。', 'error');
    return;
  }
  try {
    await loadConfig();
  } catch (err) {
    console.error('設定の読み込みに失敗:', err);
    say('つながらなかったよ。しゃしんを とると もう一度 ためすよ。', 'error');
    el.capture.disabled = false;
    return;
  }
  el.capture.disabled = false;
  say('AI を じゅんび しているよ… すこし まってね。');
  try {
    await loadModels();
    say('じゅんび できたよ！ 「しゃしんを とる」を おしてね。', 'success');
  } catch (err) {
    showModelError(err);
  }
}

start();
