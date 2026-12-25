// 中央端末に届いた写真の順番（FR2、FR2.1、FR2.2、NFR1）
// 最初の読み込みは一覧に並べるだけ。そのあとに届いた写真は、1枚ずつ大きく出してから一覧に足す。
// DOM には触らない。大きく出す処理（show）と一覧に足す処理（add）は外から渡す。

// 1枚を大きく出す時間（はじめの4割が点数の発表）。うしろで待っている枚数が多いほど短くする。
export function showMsFor(waiting) {
  if (waiting >= 10) return 1500;
  if (waiting >= 3) return 3000;
  if (waiting >= 1) return 5000;
  return 6500;
}

const byId = (a, b) => a.id - b.id;

// show(photo, ms): 大きく出し、終わったら解決する Promise を返す
// add(photo): 一覧の先頭に足す
export function createBoardFeed({ show, add }) {
  const queue = [];
  let isFirst = true;
  let running = false;

  function addSafely(photo) {
    try {
      add(photo);
    } catch (err) {
      console.error('一覧に足せませんでした:', err);
    }
  }

  async function run() {
    running = true;
    while (queue.length > 0) {
      const photo = queue.shift();
      try {
        await show(photo, showMsFor(queue.length));
      } catch (err) {
        console.error('大きく出せませんでした:', err);
      }
      addSafely(photo);
    }
    running = false;
  }

  // 終わりを待たずに戻るので、次の問い合わせは止まらない
  function receive(photos) {
    if (isFirst) {
      isFirst = false;
      for (const photo of [...photos].sort(byId)) addSafely(photo);
      return;
    }
    queue.push(...photos);
    queue.sort(byId);
    if (!running) run();
  }

  return { receive };
}
