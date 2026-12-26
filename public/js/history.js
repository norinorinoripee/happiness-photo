// 撮影ページの履歴（FR3〜FR3.3、NFR1、NFR6）
// 自分のチームの写真を新しい順に、6枚ずつ出す。画像は1枚ずつ順に読み、撮影と送信の邪魔をしない。
// 並びと読み込みの順番（createHistoryList、createLoadQueue）は DOM に触らない。
import { commentElements } from './comments.js';

const PAGE_SIZE = 6;
const RETRY_MS = 1500; // 読めなかった画像を、もう一度読むまでの間
const MAX_RETRIES = 2;
const LOAD_TIMEOUT_MS = 20000; // 返事が来ない画像で、あとの写真を止めない

// 見せる写真を決める。写真は { id, team, score, topic?, comment?, topicClear?, localImage? }。
// localImage は撮ったばかりの写真の data URL。あればサーバーに取りに行かない。
export function createHistoryList(team, pageSize = PAGE_SIZE) {
  const byId = new Map();
  let limit = pageSize;

  // サーバーの一覧を足す。ほかのチームの写真は入れず、同じ番号は1枚にする
  function merge(photos) {
    for (const photo of photos) {
      if (photo.team === team) byId.set(photo.id, { ...photo, ...byId.get(photo.id) });
    }
  }

  // 撮ったばかりの1枚を足す。出ている写真が押し出されないように、見せる枚数も1つ増やす
  function add(photo) {
    if (photo.team !== team) return;
    if (!byId.has(photo.id)) limit += 1;
    byId.set(photo.id, { ...byId.get(photo.id), ...photo });
  }

  // あとからできたひとことを、もうある記録に足す（FR1.2）。ほかの項目と枚数は変えない
  function update({ id, comment, topicClear }) {
    const photo = byId.get(id);
    if (!photo) return;
    byId.set(id, { ...photo, ...(comment ? { comment } : {}), ...(topicClear ? { topicClear } : {}) });
  }

  return {
    merge,
    add,
    update,
    get: (id) => byId.get(id),
    visible: () => [...byId.values()].sort((a, b) => b.id - a.id).slice(0, limit),
    hasMore: () => byId.size > limit,
    showMore: () => { limit += pageSize; },
  };
}

const defaultWait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 1つずつ順に読む待ち行列。load(item) は読み終わると解決する Promise を返す。
// 失敗したら少し待ってやり直し、それでもだめなら onFail(item) を呼んで次へ進む。
export function createLoadQueue({ load, onFail, wait = defaultWait }) {
  const queue = [];
  let running = false;

  async function loadWithRetry(item) {
    for (let retries = 0; ; retries++) {
      try {
        await load(item);
        return;
      } catch (err) {
        if (retries >= MAX_RETRIES) throw err;
        await wait(RETRY_MS);
      }
    }
  }

  async function run() {
    running = true;
    while (queue.length > 0) {
      const item = queue.shift();
      try {
        await loadWithRetry(item);
      } catch (err) {
        console.error('履歴の写真を読めませんでした:', err);
        try {
          onFail(item);
        } catch (failErr) {
          console.error('読めなかったことを出せませんでした:', failErr);
        }
      }
    }
    running = false;
  }

  return {
    push(item) {
      queue.push(item);
      if (!running) run();
    },
  };
}

// ---- ここから DOM ----

function loadImage(img, src) {
  return new Promise((resolve, reject) => {
    const finish = (settle, value) => {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      settle(value);
    };
    const giveUp = (reason) => {
      img.removeAttribute('src'); // 読みかけをやめ、次に同じ URL でも読み直せるようにする
      finish(reject, new Error(reason));
    };
    const timer = setTimeout(() => giveUp('時間切れ'), LOAD_TIMEOUT_MS);
    img.onload = () => finish(resolve);
    img.onerror = () => giveUp('読み込みエラー');
    img.src = src;
  });
}

function textElement(className, text) {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  return element;
}

// fetchPhotos(): サーバーの写真の一覧を返す（失敗したら拒否する Promise）
// photoUrl(photo): 画像の場所、colorOf(photo): 枠の色
// 戻り値の load、add、update は、失敗しても呼び出し元にエラーを投げない。
export function createHistory({ listEl, moreButton, messageEl, team, fetchPhotos, photoUrl, colorOf }) {
  const history = createHistoryList(team);
  const items = new Map(); // 番号 → { li, button, img, frame, hasComment? }
  const queue = createLoadQueue({
    load: (id) => loadImage(items.get(id).img, history.get(id).localImage || photoUrl(history.get(id))),
    onFail: (id) => {
      const { img, frame } = items.get(id);
      img.remove();
      frame.append(textElement('history-note', 'よみこめなかったよ'));
    },
  });
  let isLoaded = false;
  let loading = null;
  let openItem = null;

  // 写真を画面いっぱいに出す・戻す（FR3.3）。
  // 画像は no-store なので作り直さず、この要素のまま広げる。並びがずれないように、もとの高さを残す。
  function close() {
    if (!openItem) return;
    const { li, button } = openItem;
    openItem = null;
    button.classList.remove('is-open');
    button.setAttribute('aria-expanded', 'false');
    li.style.height = '';
  }

  function toggle(item) {
    const wasOpen = openItem === item;
    close();
    if (wasOpen) return;
    item.li.style.height = `${item.li.getBoundingClientRect().height}px`;
    item.button.classList.add('is-open');
    item.button.setAttribute('aria-expanded', 'true');
    openItem = item;
  }

  function createItem(photo) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'history-item';
    button.setAttribute('data-testid', 'history-item');
    button.setAttribute('aria-expanded', 'false');
    button.style.setProperty('--glow-color', colorOf(photo));

    const frame = document.createElement('span');
    frame.className = 'history-photo';
    const img = document.createElement('img');
    img.alt = 'とった しゃしん';
    img.decoding = 'async';
    frame.append(img);

    button.append(frame, textElement('history-score', `${photo.score} てん`));
    if (photo.topic) button.append(textElement('history-topic', `おだい：${photo.topic}`));
    li.append(button);

    const item = { li, button, img, frame };
    button.addEventListener('click', () => toggle(item));
    return item;
  }

  // ひとことを1回だけ足す。もう出ている項目にも、あとから足せる（画像は読み直さない）
  function showComment(item, photo) {
    if (item.hasComment) return;
    const elements = commentElements('span', 'history', photo);
    if (elements.length === 0) return;
    item.hasComment = true;
    item.button.classList.add('has-comment');
    item.button.append(...elements);
  }

  // まだ出していない写真だけを、新しい順の正しい場所に足す
  function render() {
    let previous = null;
    for (const photo of history.visible()) {
      let item = items.get(photo.id);
      if (!item) {
        item = createItem(photo);
        items.set(photo.id, item);
        if (previous) previous.after(item.li);
        else listEl.prepend(item.li);
        if (photo.localImage) item.img.src = photo.localImage;
        else queue.push(photo.id);
      }
      showComment(item, photo);
      previous = item.li;
    }
    moreButton.hidden = !history.hasMore();
  }

  function say(text) {
    messageEl.textContent = text;
    messageEl.hidden = text === '';
  }

  async function loadOnce() {
    try {
      history.merge(await fetchPhotos());
      render();
      isLoaded = true;
      say(items.size === 0 ? 'まだ しゃしんが ないよ' : '');
    } catch (err) {
      console.error('履歴を読めませんでした:', err);
      say('りれきを よみこめなかったよ');
    }
  }

  // サーバーの一覧を読む。読んでいる途中なら、それを待つ
  function load() {
    if (!loading) loading = loadOnce().finally(() => { loading = null; });
    return loading;
  }

  // 撮ったばかりの1枚を先頭に足す。一覧をまだ読めていなければ、ここで取り直す
  function add(photo) {
    try {
      history.add(photo);
      render();
      if (isLoaded) say('');
      else load();
    } catch (err) {
      console.error('履歴に足せませんでした:', err);
    }
  }

  // あとからできたひとことを足す（photo は { id, comment, topicClear? }）
  function update(photo) {
    try {
      history.update(photo);
      const item = items.get(photo.id);
      if (item) showComment(item, history.get(photo.id));
    } catch (err) {
      console.error('履歴にひとことを足せませんでした:', err);
    }
  }

  moreButton.addEventListener('click', () => {
    history.showMore();
    render();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });

  return { load, add, update };
}
