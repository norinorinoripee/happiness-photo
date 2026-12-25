## Developer Code Scan Results

くわしい一覧は、9つの成果物（`aidlc/spaces/default/codekb/happiness-photo/`）にまとめました。ここには調べた範囲と、今回の目的に関わる要点だけを書きます。

### Scan Coverage
- **Analyzed deeply**:
  - `server/`
  - `public/`
  - `config/`
  - `mock/`
  - `scripts/`
  - `test/`
  - `infra/`（`package-lock.json` を除く）
  - `.github/workflows/`
  - `README.md`、`package.json`、`.env.example`、`.gitattributes`、`.gitignore`、`data/.gitignore`
- **Skimmed only**: `package-lock.json`、`infra/package-lock.json`（直接の依存の版だけ）
- **Left out**:
  - `node_modules/`
  - `dist-mock/`
  - `.lambda-build/`
  - `data/` の中身（写真と記録）
  - `.claude/`、`aidlc/`（AI-DLC のもの）

テストとビルドは動かしていません。

### Packages Found
- happiness-photo — アプリ — JavaScript（ES モジュール） — 撮影、採点、中央端末
- happiness-photo-infra — 構成 — JavaScript（CDK） — AWS の3つのスタック

### Build System
- **Type**: npm（2つに分かれる）。画面のバンドルや変換はなし
- **Config Files**: `package.json`、`infra/package.json`、`infra/cdk.json`
- **Build Dependencies**: `build-lambda.js` → `infra`、`build-mock.js` → GitHub Pages

### APIs Discovered
- REST — `server/app.js` — ページ 3、API 5、動作の確かめ 1

### Frameworks & Libraries
- express — 4.22.3 — サーバー
- @vladmandic/face-api — 1.7.15 — ブラウザの中の判定
- そのほかは `technology-stack.md`

### Test Coverage
- **Test Directories**: `test/`（55件）、`infra/test/`（13件）
- **Test Frameworks**: Node.js 標準のテストランナー
- **Coverage Config**: あり。`server/**` の行で 80% 以上。画面の JS は対象外

### Code Quality Indicators
- **Linting**: なし
- **CI/CD**: `.github/workflows/` の `test.yml`、`deploy-aws.yml`、`pages-mock.yml`
- **Documentation**: `README.md`、`infra/README.md`。コードの説明も日本語でそろっている

### Technical Debt Signals
- `team.js` に自動テストがない
- 写真の縮小版と、一覧を区切って読む仕組みがない（`server/app.js:204-213`）
- 同じ値が構成の複数のファイルにある
- `TODO` などのコメントはない

## Handoff Summary
- **Intent-relevant finding**:
  - 履歴：`GET /api/e/:key/photos?after=` は全チーム分を返す（`server/app.js:204-213`）。画像は1枚ごとの要求で `private, no-store`（同 215-224）。流量の上限は全端末の合計で1秒 20件、一時的に 40件（`infra/lib/app-stack.js:91`）
  - お題：`/config` が返すのは `teams` と `tiers` だけ（`server/app.js:183-187`）。受付も置き場も、知らない項目を残さない
  - 演出：`public/js/effects.js` は中央端末と共通。数え上げ2秒以内、飾り5秒以内をテストが確かめる（`test/effects.test.js`）
- **Risks / follow-up**:
  - モックには写真の画像の経路がない。`team.js` に画像の場所を足すなら `scripts/build-mock.js` の置きかえも足す
  - モックの `config` は決まった2項目だけを返す（`mock/mock-api.js:35-37`）
  - 12月28日〜1月2日は `main` にマージしない決まり（`infra/README.md:154`）
