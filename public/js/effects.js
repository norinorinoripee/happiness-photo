// 点数が出る瞬間の演出（FR1〜FR1.4、NFR1〜NFR4）
// 点数の数え上げと、canvas に描くハートと星・夜空と花火。スマホと中央端末で同じものを使う。
// 読み込んだだけでは DOM に触らないので、計算の部分は Node のテストでも使える。
//
// 重なりの順（後ろから）: 夜空と花火（-1）→ ページの中身 → ハートと星 → 点数とボタン。
// 層の見た目は public/css/glow.css の effect-*。

const COUNT_MS = 1400; // 数え上げの長さ
const COUNT_GRACE_MS = 200; // 描画が止まっていても、この分だけ待ったら最後の点数を出す
const FADE_MS = 700; // 飾りが消えていく長さ
const BURST_EVERY = 0.4; // 花火の間隔（秒）。1秒に3回をこえないようにする
const LAUNCH = 0.35; // 花火が打ち上がる長さ（秒）
const MAX_DPR = 2;

const COLORS = ['#ff6f61', '#ffd23f', '#3bceac', '#4a90e2', '#ff4fa3', '#a06cd5'];

const NO_DECORATION = { kind: 'none', count: 0, durationMs: 0 };
const DECORATIONS = [
  NO_DECORATION,
  { kind: 'hearts', count: 14, durationMs: 4000 },
  { kind: 'hearts', count: 36, durationMs: 4500 },
  { kind: 'fireworks', count: 10, durationMs: 4800 },
];

// 段階の level（0〜3）ごとの飾りの種類・数・長さ。「動きを減らす」設定なら飾りなし。
export function decorationFor(level, { reduced = false } = {}) {
  const n = Math.floor(Number(level));
  if (reduced || !(n > 0)) return { ...NO_DECORATION };
  return { ...DECORATIONS[Math.min(n, DECORATIONS.length - 1)] };
}

// 数え上げの途中の点数。はじめは速く、だんだんゆっくり。終わりの時間からは score ちょうど。
export function countUpValue(score, elapsedMs, durationMs = COUNT_MS) {
  if (!(elapsedMs < durationMs)) return score;
  const p = Math.max(0, elapsedMs / durationMs);
  return Math.round(score * (1 - (1 - p) ** 2));
}

// 端末の「動きを減らす」設定
export function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ---- 絵を描く部品 ----

function drawStar(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const q = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fill();
}

function drawHeart(ctx, r) {
  ctx.beginPath();
  ctx.moveTo(0, r * 0.9);
  ctx.bezierCurveTo(-r * 1.5, -r * 0.2, -r * 0.7, -r * 1.2, 0, -r * 0.4);
  ctx.bezierCurveTo(r * 0.7, -r * 1.2, r * 1.5, -r * 0.2, 0, r * 0.9);
  ctx.fill();
}

// ハートと星: 1つずつ、遅れて出て、上っていき、消える
function makeHearts(count, seconds) {
  return Array.from({ length: count }, (_, i) => {
    const delay = Math.random() * seconds * 0.35;
    const life = (seconds - delay) * (0.8 + Math.random() * 0.2);
    return {
      x: (i + Math.random()) / count,
      // 3つに1つは画面の中ほどから出し、始まった瞬間から見えるようにする
      y: i % 3 === 0 ? 0.5 + Math.random() * 0.4 : 1.06,
      delay,
      life,
      // 短い表示のときは、速くしすぎずに途中で消す
      rise: (0.75 + Math.random() * 0.45) * Math.min(1, life / 2),
      size: 1 / 45 + Math.random() / 22,
      phase: Math.random() * 6,
      isHeart: i % 2 === 1,
    };
  });
}

function drawHearts(ctx, w, h, t, hearts) {
  // 大きな画面でも写真を隠さない大きさにする
  const unit = Math.min(w, h, 600);
  for (const p of hearts) {
    const u = (t - p.delay) / p.life;
    if (u < 0 || u >= 1) continue;
    const twinkle = 0.8 + 0.2 * Math.sin(t * 3 + p.phase);
    ctx.save();
    ctx.globalAlpha = Math.min(1, u / 0.08, (1 - u) / 0.25) * twinkle;
    ctx.translate(p.x * w + Math.sin(t * 2 + p.phase) * 12, (p.y - p.rise * u) * h);
    ctx.fillStyle = p.isHeart ? '#ff5fa2' : '#ffc928';
    if (p.isHeart) drawHeart(ctx, p.size * unit);
    else drawStar(ctx, p.size * unit);
    ctx.restore();
  }
}

// 花火: 0.4秒ごとに、場所を変えて小さく開く（画面全体は光らせない）
function makeBursts(count, seconds) {
  const life = Math.min(1.7, Math.max(0.7, seconds * 0.7));
  const fit = Math.floor((seconds - life * 0.6) / BURST_EVERY) + 1;
  const n = Math.max(2, Math.min(count, fit));
  const isTall = innerHeight > innerWidth;
  return Array.from({ length: n }, (_, k) => ({
    ...(isTall ? tallPlace(k) : widePlace(k)),
    start: k * BURST_EVERY,
    life,
    color: COLORS[(k * 2 + 1) % COLORS.length],
  }));
}

// 横長の画面: 全体に散らす
function widePlace(k) {
  return {
    x: 0.1 + 0.8 * ((k * 0.37 + Math.random() * 0.1) % 1),
    y: 0.1 + 0.62 * Math.random() * (k % 2 ? 1 : 0.35),
  };
}

// 縦長の画面: 写真のうしろに隠れないように、写真の下と左右の端に交互に開く
function tallPlace(k) {
  if (k % 2 === 0) return { x: 0.15 + 0.7 * ((k * 0.31 + Math.random() * 0.1) % 1), y: 0.62 + 0.12 * Math.random() };
  return { x: k % 4 === 1 ? 0.06 : 0.94, y: 0.08 + 0.42 * Math.random() };
}

function drawBurst(ctx, w, h, t, burst) {
  const unit = Math.min(w, h);
  const x = burst.x * w;
  const y = burst.y * h;
  const d = t - burst.start;
  if (d < 0) {
    // 打ち上がる光のすじ
    if (d < -LAUNCH) return;
    const left = (-d / LAUNCH) ** 2 * h * 0.35;
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = '#fff6c9';
    ctx.lineWidth = unit / 160;
    ctx.beginPath();
    ctx.moveTo(x, y + left);
    ctx.lineTo(x, y + left + unit * 0.06);
    ctx.stroke();
    return;
  }
  const u = d / burst.life;
  if (u >= 1) return;
  const spread = unit * 0.32 * (1 - (1 - u) ** 3);
  const drop = u * u * unit * 0.056;
  ctx.globalAlpha = 1 - u * u;
  ctx.lineWidth = unit / 130;
  for (let i = 0; i < 30; i++) {
    const a = (i * Math.PI) / 15;
    const q = spread * (i % 2 ? 1 : 0.62);
    const px = x + Math.cos(a) * q;
    const py = y + Math.sin(a) * q + drop;
    ctx.fillStyle = ctx.strokeStyle = i % 2 ? burst.color : '#fff6c9';
    ctx.beginPath();
    ctx.arc(px, py, unit / 75, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * q * 0.7, y + Math.sin(a) * q * 0.7 + drop * 0.64);
    ctx.lineTo(px, py);
    ctx.stroke();
  }
}

// ---- 飾りの層 ----

function makeCanvas(className) {
  const canvas = document.createElement('canvas');
  canvas.className = className;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas を使えません');
  return { canvas, ctx };
}

// 画面の大きさに合わせる。幅が変わったとき（端末を回したとき）だけ作り直す。
function fitCanvas(canvas, ctx, size) {
  if (size.w === innerWidth) return;
  const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
  size.w = innerWidth;
  size.h = innerHeight;
  canvas.width = Math.round(size.w * dpr);
  canvas.height = Math.round(size.h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// 飾りを始める。戻り値は、途中でも全部片づける関数（何度呼んでもよい）。
function startDecoration({ kind, count, durationMs }, host) {
  if (kind === 'none' || !(durationMs > 0)) return () => {};
  const isNight = kind === 'fireworks';
  const { canvas, ctx } = makeCanvas(isNight ? 'effect-canvas' : 'effect-canvas effect-front');
  let layer = canvas;
  if (isNight) {
    layer = document.createElement('div');
    layer.className = 'effect-night';
    layer.setAttribute('aria-hidden', 'true');
    layer.append(canvas);
  }
  layer.style.opacity = isNight ? '0' : '1';

  const seconds = durationMs / 1000;
  const items = isNight ? makeBursts(count, seconds) : makeHearts(count, seconds);
  const fadeMs = Math.min(FADE_MS, durationMs * 0.35);
  const size = { w: 0, h: 0 };
  const startedAt = performance.now();
  let frame = 0;
  let timer = 0;

  const cleanUp = () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    layer.remove();
    if (isNight) host.classList.remove('is-night');
  };

  const draw = () => {
    const elapsed = performance.now() - startedAt;
    if (elapsed >= durationMs) {
      cleanUp();
      return;
    }
    try {
      fitCanvas(canvas, ctx, size);
      ctx.clearRect(0, 0, size.w, size.h);
      const left = durationMs - elapsed;
      const fadeIn = isNight ? elapsed / Math.min(500, fadeMs) : 1;
      layer.style.opacity = String(Math.min(1, fadeIn, left / fadeMs));
      if (isNight) {
        if (left <= fadeMs) host.classList.remove('is-night');
        for (const burst of items) drawBurst(ctx, size.w, size.h, elapsed / 1000, burst);
        ctx.globalAlpha = 1;
      } else {
        drawHearts(ctx, size.w, size.h, elapsed / 1000, items);
      }
      frame = requestAnimationFrame(draw);
    } catch (err) {
      console.error('飾りを描けませんでした:', err);
      cleanUp();
    }
  };

  try {
    host.append(layer);
    if (isNight) host.classList.add('is-night');
    // 描画が止まっていても、飾りが残らないようにする
    timer = setTimeout(cleanUp, durationMs + 50);
    frame = requestAnimationFrame(draw);
  } catch (err) {
    cleanUp();
    throw err;
  }
  return cleanUp;
}

// ---- 演出の全体 ----

// reveal: 前の演出を止め、点数を数え上げ、止まった瞬間に onReveal を1回だけ呼んで飾りを始める。
//         途中で失敗しても、最後の点数と onReveal は必ず出し、呼び出し元にはエラーを投げない。
// stop:   数え上げの途中なら最後の点数まで進め、飾りと夜空をすぐに片づける。
export function createEffects() {
  let current = null;

  function stop() {
    const run = current;
    current = null;
    if (!run) return;
    run.settle();
    run.removeDecoration();
  }

  function reveal({ scoreEl, score, level, onReveal, countMs = COUNT_MS, decorationMs = Infinity, host }) {
    stop();
    let settled = false;
    let frame = 0;
    let timer = 0;
    const run = { settle, removeDecoration: () => {} };
    current = run;

    function attempt(what, fn) {
      try {
        fn();
      } catch (err) {
        console.error(`${what}に失敗:`, err);
      }
    }

    function settle() {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (frame) cancelAnimationFrame(frame);
      attempt('点数の表示', () => {
        scoreEl.textContent = String(score);
        scoreEl.classList.remove('is-counting');
      });
      attempt('光の表示', () => onReveal && onReveal());
      // stop() から呼ばれたときは、飾りを始めない
      if (current !== run) return;
      attempt('飾りの表示', () => {
        const plan = decorationFor(level, { reduced: prefersReducedMotion() });
        plan.durationMs = Math.min(plan.durationMs, decorationMs);
        run.removeDecoration = startDecoration(plan, host || document.body);
      });
    }

    try {
      if (prefersReducedMotion() || !(countMs > 0)) {
        settle();
        return;
      }
      scoreEl.textContent = '0';
      timer = setTimeout(settle, countMs + COUNT_GRACE_MS);
      scoreEl.classList.add('is-counting');
      const startedAt = performance.now();
      const tick = () => {
        frame = 0;
        const elapsed = performance.now() - startedAt;
        if (elapsed >= countMs) {
          settle();
          return;
        }
        scoreEl.textContent = String(countUpValue(score, elapsed, countMs));
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    } catch (err) {
      console.error('数え上げに失敗:', err);
      settle();
    }
  }

  return { reveal, stop };
}
