// サーバーの起動（NFR2）
// 環境変数:
//   EVENT_KEY  必須。16文字以上の推測されにくい鍵
//   PORT       初期値 3000
//   DATA_DIR   初期値 data/（リポジトリ直下からの場所）
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fail(message) {
  console.error(`起動できません: ${message}`);
  process.exit(1);
}

const eventKey = process.env.EVENT_KEY;
if (!eventKey) {
  fail('環境変数 EVENT_KEY がありません。README の「EVENT_KEY の決め方」を見て設定してください。');
}
if (eventKey.length < 16) {
  fail('EVENT_KEY が短すぎます。16文字以上にしてください。');
}
if (!/^[A-Za-z0-9_-]+$/.test(eventKey)) {
  fail('EVENT_KEY には英数字と - _ だけを使ってください（URL に入れるため）。');
}

const port = process.env.PORT === undefined ? 3000 : Number(process.env.PORT);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  fail(`PORT が正しくありません: ${process.env.PORT}`);
}
const dataDir = path.resolve(ROOT, process.env.DATA_DIR || 'data');

process.on('unhandledRejection', (reason) => {
  console.error('処理されなかったエラー:', reason);
});

let app;
try {
  app = await createApp({ eventKey, dataDir });
} catch (err) {
  fail(err.message);
}

const server = app.listen(port, () => {
  const hosts = ['localhost'];
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) hosts.push(a.address);
    }
  }
  console.log(`幸せ度フォトのサーバーが動きました（ポート ${port}、保存先 ${dataDir}）`);
  for (const host of hosts) {
    const base = `http://${host}:${port}/e/${eventKey}`;
    console.log(`\n[${host}]`);
    for (let team = 1; team <= 4; team++) console.log(`  チーム${team}: ${base}/team/${team}`);
    console.log(`  中央端末: ${base}/board`);
    console.log(`  QR ページ: ${base}/qr`);
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') fail(`ポート ${port} はほかのプログラムが使っています。PORT を変えてください。`);
  fail(err.message);
});
