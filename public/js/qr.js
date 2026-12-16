// QR ページ: 4チームの撮影ページの QR コードを並べる（FR1.1）
const match = location.pathname.match(/^\/e\/([^/]+)\/qr\/?$/);
const key = match ? match[1] : '';

const list = document.getElementById('qr-list');
const message = document.getElementById('qr-message');
const boardUrl = document.getElementById('board-url');

async function start() {
  if (!match) {
    message.textContent = 'この ページの URL が ちがうみたい。';
    return;
  }
  try {
    const res = await fetch(`/api/e/${key}/qr`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`qr ${res.status}`);
    const { items, boardUrl: board } = await res.json();
    for (const item of items) {
      const li = document.createElement('li');
      li.className = 'qr-item';
      li.setAttribute('data-testid', 'qr-item');
      const title = document.createElement('h2');
      title.textContent = item.name;
      const img = document.createElement('img');
      img.src = item.qr;
      img.alt = `${item.name} の QR コード`;
      const link = document.createElement('a');
      link.href = item.url;
      link.textContent = item.url;
      link.className = 'qr-url';
      li.append(title, img, link);
      list.append(li);
    }
    boardUrl.href = board;
    boardUrl.textContent = board;
    message.textContent = '';
  } catch (err) {
    console.error('QR コードの読み込みに失敗:', err);
    message.textContent = 'QR コードを よみこめなかったよ。ページを よみこみなおしてね。';
  }
}

start();
