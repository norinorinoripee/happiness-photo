// GitHub Pages 用のモックを作る: node scripts/build-mock.js [出力先]
// 本物の public/ の画面と JS をそのまま使い、サーバーへの通信だけを mock/mock-api.js に置きかえる。
// 環境変数 MOCK_BASE_URL に公開先の URL（例: https://<user>.github.io/happiness-photo/）を渡すと、
// QR コードがその URL を指す。
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, process.argv[2] || 'dist-mock');
const BASE_URL = new URL(process.env.MOCK_BASE_URL || 'http://localhost:8080/').href.replace(/\/?$/, '/');
const FACE_API = path.join(ROOT, 'node_modules', '@vladmandic', 'face-api');
const MODELS = ['tiny_face_detector_model', 'face_expression_model'];

// 置きかえる文字列が見つからなければ止める（本物の JS が変わったら気づけるように）
function replaceExact(source, file, pairs) {
  let out = source;
  for (const [from, to] of pairs) {
    if (!out.includes(from)) throw new Error(`${file} に置きかえ元が見つかりません: ${from}`);
    out = out.split(from).join(to);
  }
  return out;
}

const JS_PATCHES = {
  'team.js': [
    ["const FACE_API_URL = '/vendor/face-api/dist/face-api.esm.js';",
      "const FACE_API_URL = new URL('vendor/face-api/dist/face-api.esm.js', document.baseURI).href;"],
    ["const MODEL_URL = '/vendor/face-api/model';",
      "const MODEL_URL = new URL('vendor/face-api/model', document.baseURI).href.replace(/\\/$/, '');"],
    ['const match = location.pathname.match(/^\\/e\\/([^/]+)\\/team\\/(\\d+)\\/?$/);',
      "const match = ['', 'mock', new URLSearchParams(location.search).get('team') || '1'];"],
    ['const apiBase = `/api/e/${key}`;', 'const apiBase = `./api/e/${key}`;'],
    ['return `${apiBase}/photos/${photo.id}.jpg`;', 'return photo.image;'],
  ],
  'board.js': [
    ['const match = location.pathname.match(/^\\/e\\/([^/]+)\\/board\\/?$/);', "const match = ['', 'mock'];"],
    ['const apiBase = `/api/e/${key}`;', 'const apiBase = `./api/e/${key}`;'],
    ['return `${apiBase}/photos/${photo.id}.jpg`;', 'return photo.image;'],
  ],
  'qr.js': [
    ['const match = location.pathname.match(/^\\/e\\/([^/]+)\\/qr\\/?$/);', "const match = ['', 'mock'];"],
    ['fetch(`/api/e/${key}/qr`', 'fetch(`./api/e/${key}/qr`'],
  ],
};

const BANNER = '<div class="mock-banner">モック版：写真はこのブラウザの中だけに残ります。 <a href="./index.html">もどる</a></div>';

async function buildHtml(name) {
  let html = await readFile(path.join(ROOT, 'public', name), 'utf8');
  html = replaceExact(html, name, [
    ['href="/static/css/', 'href="./static/css/'],
    ['src="/static/js/', 'src="./static/js/'],
    ['</head>', '  <link rel="stylesheet" href="./mock.css">\n</head>'],
    ['<script type="module"', '<script src="./mock-config.js"></script>\n  <script src="./mock-api.js"></script>\n  <script type="module"'],
  ]);
  if (name === 'qr.html') html = replaceExact(html, name, [['href="/asobikata"', 'href="./howto.html"']]);
  html = html.replace(/<body([^>]*)>/, `<body$1>\n  ${BANNER}`);
  await writeFile(path.join(OUT, name), html);
}

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(path.join(OUT, 'static', 'js'), { recursive: true });
  await mkdir(path.join(OUT, 'vendor', 'face-api', 'model'), { recursive: true });
  await mkdir(path.join(OUT, 'vendor', 'face-api', 'dist'), { recursive: true });

  await cp(path.join(ROOT, 'public', 'css'), path.join(OUT, 'static', 'css'), { recursive: true });
  const jsFiles = [
    'glow.js', 'scoring.js', 'effects.js', 'board-feed.js', 'comments.js', 'outbox.js', 'topics.js', 'history.js', 'device.js',
    'team.js', 'board.js', 'qr.js',
  ];
  for (const file of jsFiles) {
    let js = await readFile(path.join(ROOT, 'public', 'js', file), 'utf8');
    if (JS_PATCHES[file]) js = replaceExact(js, file, JS_PATCHES[file]);
    await writeFile(path.join(OUT, 'static', 'js', file), js);
  }
  for (const name of ['team.html', 'board.html', 'qr.html']) await buildHtml(name);
  // 説明ページは通信をしないので、そのまま使う
  await cp(path.join(ROOT, 'public', 'howto.html'), path.join(OUT, 'howto.html'));

  await cp(path.join(FACE_API, 'dist', 'face-api.esm.js'), path.join(OUT, 'vendor', 'face-api', 'dist', 'face-api.esm.js'));
  for (const m of MODELS) {
    for (const ext of ['-weights_manifest.json', '.bin']) {
      await cp(path.join(FACE_API, 'model', m + ext), path.join(OUT, 'vendor', 'face-api', 'model', m + ext));
    }
  }

  for (const file of ['index.html', 'mock.css', 'mock-api.js']) {
    await cp(path.join(ROOT, 'mock', file), path.join(OUT, file));
  }

  const teams = JSON.parse(await readFile(path.join(ROOT, 'config', 'teams.json'), 'utf8'));
  const { tiers } = JSON.parse(await readFile(path.join(ROOT, 'config', 'glow.json'), 'utf8'));
  const topics = JSON.parse(await readFile(path.join(ROOT, 'config', 'topics.json'), 'utf8'));
  const items = await Promise.all(teams.map(async (t) => {
    const url = new URL(`team.html?team=${t.id}`, BASE_URL).href;
    return { team: t.id, name: t.name, url, qr: await QRCode.toDataURL(url, { margin: 1, width: 320 }) };
  }));
  const qr = { items, boardUrl: new URL('board.html', BASE_URL).href };
  await writeFile(path.join(OUT, 'mock-config.js'),
    `window.__MOCK_CONFIG__ = ${JSON.stringify({ teams, tiers, topics, qr })};\n`);
  await writeFile(path.join(OUT, '.nojekyll'), '');

  console.log(`モックを作りました: ${path.relative(ROOT, OUT)}/（QR の URL: ${BASE_URL}）`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
