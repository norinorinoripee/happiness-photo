// 写真のひとこと（FR1.1、FR1.2、FR2〜FR2.2、NFR2、NFR5）
// スマホ、中央端末、履歴で同じ言葉と目印を使う。要素を作る commentElements のほかは DOM に触らない。
import { showMsFor } from './board-feed.js';

const COMMENT_MARK = '🎤 ';
const CLEAR_TEXT = '⭐ おだい クリア！';
const WAIT_LIMIT_MS = 60000; // 中央端末が、1枚のひとことを待つ長さの上限
const READ_MS = 3000; // 大きな表示で、ひとことを読める長さ
const MAX_SHOW_MS = 8000; // 大きく出す長さの上限（消えていく分も入れる）

// 画面に出す文。ひとことがないときと、お題のクリアでないときは ''（できなかったことは出さない。FR2.1）
export function commentParts(photo) {
  const hasComment = typeof photo?.comment === 'string' && photo.comment !== '';
  return {
    text: hasComment ? COMMENT_MARK + photo.comment : '',
    clear: photo?.topicClear === true ? CLEAR_TEXT : '',
  };
}

// 出すものだけの要素の配列（なければ空）。AI の文は文字としてだけ入れる（NFR5）
export function commentElements(tag, classPrefix, photo) {
  const { text, clear } = commentParts(photo);
  return [[`${classPrefix}-clear`, clear], [`${classPrefix}-comment`, text]]
    .filter(([, content]) => content !== '')
    .map(([className, content]) => {
      const element = document.createElement(tag);
      element.className = className;
      element.textContent = content;
      return element;
    });
}

// ひとことを待っている写真を数え、どこから問い合わせ直せばよいかを決める。
// add(id):       待ち始める。前に見た番号は、もう待たない
// done(id):      待つのをやめる
// after(lastId): 問い合わせの after に使う番号。待っている写真があれば、それも返ってくる番号まで戻す
export function createCommentWaiter({ now = Date.now, limitMs = WAIT_LIMIT_MS } = {}) {
  const seen = new Set();
  const waiting = new Map(); // 番号 → 待ち始めた時刻

  return {
    add(id) {
      if (seen.has(id)) return;
      seen.add(id);
      waiting.set(id, now());
    },
    done(id) {
      seen.add(id);
      waiting.delete(id);
    },
    after(lastId) {
      for (const [id, startedAt] of waiting) {
        if (now() - startedAt > limitMs) waiting.delete(id);
      }
      return Math.min(lastId, ...[...waiting.keys()].map((id) => id - 1));
    },
  };
}

// 大きく出している途中でひとことが出たとき、READ_MS だけ読めるように延ばす長さ（ミリ秒）。
// ms: 決めてあった長さ、shownAtMs: 大きく出してからひとことが出るまで、leaveMs: 消えていく長さ（どちらも ms の中）
// うしろで写真が待っているとき（ms がいちばん長い値でないとき）は延ばさない。
export function bigShowExtraMs({ ms, shownAtMs, leaveMs }) {
  if (ms < showMsFor(0)) return 0;
  const neededMs = Math.min(MAX_SHOW_MS, shownAtMs + READ_MS + leaveMs);
  return Math.max(0, neededMs - ms);
}
