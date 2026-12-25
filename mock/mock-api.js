// GitHub Pages 用モックの API（サーバーの代わり）
// 本物のページの JS が呼ぶ /api/e/<key>/... への fetch を横取りし、
// このブラウザの IndexedDB に写真と点数を残す。ほかの端末とは共有しない。
(() => {
  const CONFIG = window.__MOCK_CONFIG__; // build-mock.js が埋め込む { teams, tiers, topics, qr }
  const DB_NAME = 'happiness-photo-mock';
  const STORE = 'photos';

  // AI の代わりに出す、見本のひとこと
  const SAMPLE_COMMENTS = [
    'おおーっと！ みんな そろって さいこうの えがおだー！',
    'きまったー！ カメラに むかって とびきりの ポーズです！',
    'これは すごい！ おへやが いっきに もりあがって おります！',
    'さあ ごらんください！ にこにこの えがおが かがやいて いるー！',
    'でましたー！ きょう いちばんの たのしい いちまいです！',
  ];
  const COMMENT_DELAY_MS = 1200;

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function tx(mode, fn) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const result = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(result && 'result' in result ? result.result : result);
      t.onerror = () => reject(t.error);
    });
  }

  const json = (status, body) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

  async function handle(path, init) {
    const method = (init && init.method ? init.method : 'GET').toUpperCase();
    if (path === 'config' && method === 'GET') {
      return json(200, { teams: CONFIG.teams, tiers: CONFIG.tiers, topics: CONFIG.topics, comments: true });
    }
    if (path === 'qr' && method === 'GET') {
      return json(200, CONFIG.qr);
    }
    if (path === 'photos' && method === 'POST') {
      const body = JSON.parse(init.body);
      const okTeam = CONFIG.teams.some((t) => t.id === Number(body.team));
      if (!okTeam) return json(400, { error: 'チームの番号が正しくありません' });
      if (!Number.isInteger(body.score) || body.score < 0 || body.score > 100) {
        return json(400, { error: '点数は 0〜100 の整数にしてください' });
      }
      if (body.topic && (typeof body.topic !== 'string' || [...body.topic].length > 40)) {
        return json(400, { error: 'お題は40文字以内の文字列にしてください' });
      }
      if (typeof body.image !== 'string' || !body.image.startsWith('data:image/jpeg;base64,')) {
        return json(400, { error: '画像は JPEG の data URL で送ってください' });
      }
      const record = {
        team: Number(body.team),
        score: body.score,
        image: body.image,
        createdAt: new Date().toISOString(),
        ...(body.topic ? { topic: body.topic } : {}),
      };
      const id = await tx('readwrite', (s) => s.add(record));
      const { image, ...photo } = { id, ...record };
      return json(201, { photo });
    }
    // ひとこと：少し待ってから、見本の文を番号の順に選ぶ。2回目からは前と同じものを返す
    const commentPath = path.match(/^photos\/(\d+)\/comment$/);
    if (commentPath && method === 'POST') {
      const id = Number(commentPath[1]);
      let record = await tx('readonly', (s) => s.get(id));
      if (!record) return json(404, { error: '見つかりません' });
      if (!record.comment) {
        await new Promise((resolve) => setTimeout(resolve, COMMENT_DELAY_MS));
        const isClear = Boolean(record.topic) && id % 2 === 1; // お題のクリアは1つおきに出す
        record = { ...record, comment: SAMPLE_COMMENTS[id % SAMPLE_COMMENTS.length], ...(isClear ? { topicClear: true } : {}) };
        await tx('readwrite', (s) => s.put(record));
      }
      const { image, ...photo } = record;
      return json(200, { photo });
    }
    if (path.startsWith('photos') && method === 'GET') {
      const after = Number(new URLSearchParams(path.split('?')[1] || '').get('after') || 0);
      const all = await tx('readonly', (s) => s.getAll());
      return json(200, { photos: all.filter((p) => p.id > after) });
    }
    return json(404, { error: '見つかりません' });
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const m = url.pathname.match(/\/api\/e\/[^/]+\/(.*)$/);
    if (url.origin !== location.origin || !m) return realFetch(input, init);
    return handle(m[1] + url.search, init).catch((err) => json(500, { error: String(err) }));
  };

  window.__mockReset = () => tx('readwrite', (s) => s.clear());
})();
