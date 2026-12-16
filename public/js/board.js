// 中央端末ページ（FR4、FR4.1、NFR1、NFR2）
// 3秒ごとに新しい写真を問い合わせ、一覧の先頭に足す。操作はいらない。
import { pickTier } from './glow.js';

const POLL_MS = 3000;

const match = location.pathname.match(/^\/e\/([^/]+)\/board\/?$/);
const key = match ? match[1] : '';
const apiBase = `/api/e/${key}`;

const list = document.getElementById('board-list');
const status = document.getElementById('board-status');

let config = null; // { teams, tiers }
let lastId = 0;
let count = 0;

function teamName(id) {
  const t = config && config.teams.find((x) => x.id === id);
  return t ? t.name : `チーム${id}`;
}

function renderItem(photo) {
  const tier = pickTier(photo.score, config ? config.tiers : []);
  const level = tier ? Number(tier.level) || 0 : 0;

  const li = document.createElement('li');
  li.className = 'board-item';
  li.setAttribute('data-testid', 'board-item');

  const frame = document.createElement('div');
  frame.className = `photo-frame glow glow-level-${level}`;
  frame.style.setProperty('--glow-color', tier && tier.color ? tier.color : 'transparent');
  const img = document.createElement('img');
  img.src = `${apiBase}/photos/${photo.id}.jpg`;
  img.alt = `${teamName(photo.team)} の しゃしん`;
  img.loading = 'lazy';
  frame.appendChild(img);

  const caption = document.createElement('p');
  caption.className = 'board-caption';
  const name = document.createElement('span');
  name.className = 'board-team';
  name.textContent = teamName(photo.team);
  const score = document.createElement('span');
  score.className = 'board-score';
  score.textContent = `${photo.score} てん`;
  caption.append(name, score);
  if (tier && tier.label) {
    const label = document.createElement('span');
    label.className = 'board-tier';
    label.textContent = tier.label;
    caption.append(label);
  }

  li.append(frame, caption);
  return li;
}

async function loadConfig() {
  const res = await fetch(`${apiBase}/config`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`config ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data.tiers) || !Array.isArray(data.teams)) throw new Error('config の形が正しくない');
  config = data;
}

async function poll() {
  try {
    if (!config) await loadConfig();
    const res = await fetch(`${apiBase}/photos?after=${lastId}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`photos ${res.status}`);
    const { photos } = await res.json();
    const sorted = [...photos].sort((a, b) => a.id - b.id);
    for (const photo of sorted) {
      list.prepend(renderItem(photo));
      lastId = Math.max(lastId, photo.id);
      count += 1;
    }
    status.textContent = count === 0 ? 'しゃしんを まっているよ…' : `いままでの しゃしん: ${count} まい`;
    status.dataset.kind = 'info';
  } catch (err) {
    // 通信に失敗しても、次の問い合わせを続ける
    console.error('問い合わせに失敗:', err);
    status.textContent = 'つながるのを まっているよ…';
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
