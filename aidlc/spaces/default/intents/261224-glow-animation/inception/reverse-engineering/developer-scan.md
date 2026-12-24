# 開発者によるコードの調査

調べた範囲はリポジトリ全体（`./`）、深さは Minimal です。コミットは `b2f9e72e07a469239f377b1a7f24e7bdf21462ac` です。読むだけで、テスト・ビルド・アプリは動かしていません。

## Developer Code Scan Results

### Scan Coverage
- **Analyzed deeply**:
  - `public/`（HTML 3つ、CSS 2つ、JS 5つ）
  - `config/`、`mock/`、`scripts/`
  - `server/`
  - `infra/`（`bin/`、`lib/`、`bootstrap/`、`test/`、`config.js`、`cdk.json`、`package.json`、`README.md`）
  - `test/`（`helpers/` を含む）
  - `.github/workflows/`
  - 直下の `package.json`、`README.md`、`.env.example`、`.gitignore`、`.gitattributes`、`data/.gitignore`
- **Skimmed only**:
  - `package-lock.json`、`infra/package-lock.json`（直接の依存の版だけを確認）
- **Left out**:
  - `node_modules/`、`infra/node_modules/`
  - `.lambda-build/`、`dist-mock/`、`infra/cdk.out/`
  - `data/` の中身（実行時の写真と記録）
  - `.claude/`、`aidlc/`（AI-DLC 自身のもの）

### Packages Found
- `happiness-photo` — Web アプリ（画面とサーバー） — JavaScript（ES モジュール） — 写真を撮り、笑顔を点数にして光らせ、中央端末に集める
- `happiness-photo-infra` — AWS の構成 — JavaScript（CDK） — 本番の AWS を作る。アプリとは `package.json` を分けている

### Build System
- **Type**: npm。画面の JS と CSS はバンドルも変換もせず、そのまま配る
- **Config Files**: `package.json`、`infra/package.json`、`infra/cdk.json`
- **Build Dependencies**: `infra` → `.lambda-build/`（`scripts/build-lambda.js` が作る）。`dist-mock/` は `scripts/build-mock.js` が `public/`、`config/`、`mock/`、face-api から作る

### APIs Discovered
- REST — `server/app.js` — `/api/e/:key/` の下に5つ、`/api/healthz` が1つ
- ページ — `server/app.js` — `/e/:key/` の下に3つ
- 静的な部品 — `server/app.js`（手元）と CloudFront（本番） — `/static/*`、`/vendor/face-api/*`

### Frameworks & Libraries
- Express — 4.22.3 — サーバー
- @vladmandic/face-api — 1.7.15 — ブラウザの中での顔と表情の判定
- @codegenie/serverless-express — 4.17.1 — Express を Lambda で動かす
- AWS SDK for JavaScript v3 — 3.1194.0 — S3、DynamoDB、SSM
- qrcode — 1.5.4 — QR コード
- aws-cdk-lib — 2.279.0、aws-cdk — 2.1151.0、constructs — 10.8.1 — AWS の構成

### Test Coverage
- **Test Directories**: `test/`（42件）、`infra/test/`（13件）
- **Test Frameworks**: Node.js 標準のテストランナー
- **Coverage Config**: あり。`server/**` の行カバレッジ 80%（`package.json` の `test:coverage` と `test.yml`）

### Code Quality Indicators
- **Linting**: なし（フォーマッタもなし）
- **CI/CD**: `.github/workflows/test.yml`、`deploy-aws.yml`、`pages-mock.yml`
- **Documentation**: `README.md` と `infra/README.md` があり、各ファイルの先頭に役目と要件の番号が書かれている

### Technical Debt Signals
- 光り方を画面に当てる処理が `public/js/team.js`（`applyGlow`）と `public/js/board.js`（`renderItem`）に重なっている
- ブラウザの中の動き（`team.js`、`board.js`、CSS）の自動テストがない
- pull request の CI は `npm run build:mock` を動かさない。モックが壊れても、分かるのは `main` へのマージのあと
- `README.md` は1周目の内容が中心で、AWS の本番のことは `infra/README.md` にだけある
- `TODO`、`FIXME`、`HACK` はなし

## Handoff Summary
- **Intent-relevant finding**: 光り方は `config/glow.json`（段階）→ `GET /config` → `pickTier`（`public/js/glow.js`）→ `glow-level-N` と `--glow-color` → `public/css/glow.css` の順で決まる。見た目だけなら `glow.css` の変更で両方の画面に効く。
- **Risks / follow-up**:
  - 中央端末は、開いたときの全写真も新着も同じ `poll()` で足す。「届いた瞬間の演出」を足すなら、最初の読み込みと新着を分ける必要がある。
  - スマホでは、同じ段階が続くとクラスを外してすぐ付け直すだけなので、1回だけ流れる演出は再生し直されないことがある。
  - 中央端末の写真は減らず、段階1〜3は影と明るさをずっと動かし続ける。枚数が増えたときの重さは未測定。
  - `scripts/build-mock.js` は、写す JS の名前と置きかえる行を決め打ちしている。JS を足す・行を変えるときは一緒に直す。
  - 配ったあと最大5分は、ブラウザに古い CSS と JS が残ることがある。
  - `test/glow.test.js` は境目（40・70・90）を、`test/app.test.js` は段階が4つであることを確かめている。
  - `infra/README.md` では、12月28日〜1月2日は `main` にマージしない決まり。
  - 詳しい根拠は、知識ベースの `code-structure.md`（光る処理）と `code-quality-assessment.md`（リスク）に置く。
