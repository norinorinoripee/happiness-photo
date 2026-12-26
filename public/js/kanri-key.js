// 管理の鍵の読み取り（FR1.1）。DOM に触らないので、Node のテストでも使える。

const KEY_PATTERN = /^[A-Za-z0-9_-]{16,}$/;

// 入力欄の文字から鍵を取り出す。今までの URL（…/e/<鍵>/qr など）を貼ったときは、中の鍵だけにする。
// 鍵の形でなければ null
export function adminKeyFrom(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  const inUrl = trimmed.match(/\/e\/([^/?#]+)/i);
  const key = inUrl ? inUrl[1] : trimmed;
  return KEY_PATTERN.test(key) ? key : null;
}
