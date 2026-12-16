// 実際のブラウザ（Chromium、Playwright）で撮影ページと中央端末ページを確かめるスモークテスト。
// 使い方: リポジトリ直下でサーバーを起動したうえで
//   BASE_URL=http://127.0.0.1:3100 EVENT_KEY=<鍵> node <このファイル>
// 確かめること: AI の読み込み（FR2）、顔のない画像で撮り直しの案内（FR2.1）、
// 顔の写った写真で点数と光り方の表示（FR2、FR3）、送信と中央端末の一覧への追加（FR4、FR4.1）。
const path = require('path');
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL;
const KEY = process.env.EVENT_KEY;
const ROOT = process.cwd();
const FACE_IMAGE = path.join(ROOT, 'node_modules/@vladmandic/face-api/demo/sample6.jpg');

function check(cond, label, results) {
  results.push({ label, ok: Boolean(cond) });
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${label}`);
}

(async () => {
  if (!BASE || !KEY) {
    console.error('BASE_URL と EVENT_KEY を指定してください');
    process.exit(2);
  }
  const results = [];
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const team = await context.newPage();
    team.on('console', (m) => { if (m.type() === 'error') console.log('  [team console]', m.text()); });
    await team.goto(`${BASE}/e/${KEY}/team/2`);
    await team.waitForFunction(
      () => /じゅんび できたよ|じゅんびが できなかった/.test(document.querySelector('[data-testid=message]').textContent),
      null,
      { timeout: 120000 },
    );
    const ready = await team.textContent('[data-testid=message]');
    check(/じゅんび できたよ/.test(ready), `AI の読み込み（メッセージ: ${ready.trim()}）`, results);
    check((await team.textContent('#team-name')).includes('チーム2'), 'URL のチーム（チーム2）が表示される', results);

    // 顔のない画像（無地の JPEG）をブラウザの中で作る
    const blankB64 = await team.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 640; c.height = 480;
      const g = c.getContext('2d');
      g.fillStyle = '#88aacc'; g.fillRect(0, 0, 640, 480);
      return c.toDataURL('image/jpeg', 0.9).split(',')[1];
    });
    await team.setInputFiles('#camera-input', { name: 'blank.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(blankB64, 'base64') });
    await team.waitForFunction(() => /顔が見つからなかった|うまく いかなかった/.test(document.querySelector('[data-testid=message]').textContent), null, { timeout: 60000 });
    const noFace = await team.textContent('[data-testid=message]');
    check(noFace.includes('顔が見つからなかったよ。もう一回撮ってね'), `顔がないと撮り直しの案内（${noFace.trim()}）`, results);
    check(await team.isEnabled('[data-testid=capture-button]'), '案内のあと、すぐ次の撮影ができる', results);

    // 顔の写った見本の写真
    await team.setInputFiles('#camera-input', FACE_IMAGE);
    await team.waitForFunction(() => /おくったよ|おくれなかった|顔が見つからなかった|うまく いかなかった/.test(document.querySelector('[data-testid=message]').textContent), null, { timeout: 90000 });
    const sent = await team.textContent('[data-testid=message]');
    const score = Number((await team.textContent('[data-testid=result-score]')).trim());
    const frameClass = await team.getAttribute('#result-frame', 'class');
    check(Number.isInteger(score) && score >= 70 && score <= 100, `笑顔の写真に高い点数（70 点以上、${score} 点）`, results);
    check(/glow-level-\d/.test(frameClass || ''), `点数に応じた光り方のクラス（${frameClass}）`, results);
    check(sent.includes('おくったよ'), `中央端末へ送れた（${sent.trim()}）`, results);

    // 中央端末
    const board = await context.newPage();
    await board.setViewportSize({ width: 1280, height: 800 });
    await board.goto(`${BASE}/e/${KEY}/board`);
    await board.waitForSelector('[data-testid=board-item]', { timeout: 15000 });
    const items = await board.$$('[data-testid=board-item]');
    const boardText = await board.textContent('[data-testid=board-list]');
    check(items.length >= 1, `中央端末の一覧に写真が出る（${items.length} 枚）`, results);
    check(boardText.includes(String(score)), '中央端末にスマホと同じ点数が出る', results);
    const boardGlow = await items[0].evaluate((n) => [n.className, ...[...n.querySelectorAll('*')].map((c) => c.className)].join(' '));
    const phoneLevel = (frameClass.match(/glow-level-(\d)/) || [])[1];
    check(boardGlow.includes(`glow-level-${phoneLevel}`), `中央端末でも同じ段階で光る（glow-level-${phoneLevel}）`, results);
    await board.screenshot({ path: path.join(__dirname, 'board-smoke.png') });
    await team.screenshot({ path: path.join(__dirname, 'team-smoke.png') });

    // 鍵が違うと見られない
    const res = await context.request.get(`${BASE}/e/wrong-key-wrong-key-123/board`);
    check(res.status() === 404, `鍵が違うと 404（${res.status()}）`, results);
  } finally {
    await browser.close();
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n合計 ${results.length} 件、成功 ${results.length - failed} 件、失敗 ${failed} 件`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('スモークテストが止まりました:', err);
  process.exit(1);
});
