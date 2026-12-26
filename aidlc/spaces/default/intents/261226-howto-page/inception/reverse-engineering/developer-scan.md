## Developer Code Scan Results

対象はコミット 080a622。前の記録（9c23881）からの差分9ファイルと、説明ページに関わる場所を読みました。テストとビルドは動かしていません。

### Scan Coverage
- **Analyzed deeply**:
  - `./`（変わっていないファイルは、9c23881 から差分がないことを根拠に、前の記録の結果を使った）
  - 差分：`README.md`、`public/team.html`、`public/css/app.css`、`public/js/team.js`、`public/js/effects.js`、`public/js/outbox.js`、`scripts/build-mock.js`、`test/effects.test.js`、`test/outbox.test.js`
  - 読み直し：`server/app.js`、`public/qr.html`、`public/js/qr.js`、`scripts/build-lambda.js`、`config/glow.json`、`mock/index.html`、`infra/lib/app-stack.js` の CloudFront の部分、`deploy-aws.yml` の部品の書き込みとスモークテスト
- **Skimmed only**:
  - `package-lock.json`
  - `infra/package-lock.json`
- **Left out**:
  - `node_modules/`、`infra/node_modules/`
  - `infra/cdk.out/`
  - `data/` の中身
  - `.claude/`、`aidlc/`

### Packages Found
- アプリ（`package.json`） — Web アプリ — JavaScript — 画面、サーバー、モック
- `infra/`（`infra/package.json`） — CDK — JavaScript — AWS の構成

### Build System
- **Type**: npm。画面のバンドルや変換はない
- **Config Files**: `package.json`、`infra/package.json`、`infra/cdk.json`
- **Build Dependencies**: `infra/lib/app-stack.js` → `build-lambda.js` が作る `.lambda-build/`

### APIs Discovered
- ページ — `server/app.js` — 3つ（撮影、中央端末、QR）。どれも鍵が要る
- REST — `server/app.js` — 鍵つき6つと、鍵なしの `/api/healthz`

### Frameworks & Libraries
- 前の記録から変わりなし（`package.json` に差分なし）

### Test Coverage
- **Test Directories**: `test/`、`infra/test/`
- **Test Frameworks**: Node.js 標準のテストランナー
- **Coverage Config**: あり（`server/**` で 80%）。`test/outbox.test.js` に3件増えた

### Code Quality Indicators
- **Linting**: なし
- **CI/CD**: `.github/workflows/`。前の記録から変わりなし
- **Documentation**: `README.md` と `infra/README.md`。日本語の説明コメントあり

### Technical Debt Signals
- `scripts/build-mock.js`：HTML と JS のファイルの名前を決め打ちしている
- `public/js/team.js` の `handleFile`：判定モデルを読めないときだけ、前の写真の結果が残る

## Handoff Summary
- **Intent-relevant finding**: 鍵なしで開けるページは今はない。`server/app.js` の `sendPage` は鍵を見ず、経路に付けた `requireKey` だけが鍵を確かめる。`requireKey` なしの経路を404の処理より前に1行足せば、`/asobikata` を開ける。CloudFront は `/static/*` と `/vendor/*` のほかを全部 Lambda に渡し、`build-lambda.js` は `public/*.html` を全部写すので、この2つは直さなくてよい。
- **Risks / follow-up**:
  - `build-mock.js` は HTML を3つ決め打ちで写す。足すなら `buildHtml` が問題になる。`<script type="module"` などの4つの文字がない HTML では止まる。
  - `qr.html` に `/asobikata` へのリンクを足すと、モックでは書きかえられずに切れる。
  - 鍵なしのページからは鍵が分からないので、撮影ページや QR ページへのリンクは作れない。鍵をこのページに書いてはいけない。
  - 光り方は4段階：0〜39 ほんのり、40〜69 ふんわり、70〜89 きらきら、90〜100 まぶしい（`config/glow.json`）。文に書き写すと、設定を変えたときにずれる。`config` の API は鍵が要る。
  - 画像などを `public/` に置いても、配る経路がない（CSS か HTML の中に書けば足りる）。
  - スモークテストはページの HTML を見ない。
  - `app.css` はブラウザに 300秒残るので、配った直後は新しい HTML に古い CSS が当たることがある。
