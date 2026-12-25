## Developer Code Scan Results

調べたコミットは `c5ecbbb`、広さは Full、深さは Minimal です。テストもビルドも動かしていません。くわしい内容は、公開した CodeKB の9ファイルにあります。

### Scan Coverage
- **Analyzed deeply**: `./`（リポジトリ全体）
  - 読み直したもの：`server/`、`public/js/` の `team.js`・`history.js`・`topics.js`・`board.js`・`board-feed.js`・`effects.js`、`mock/mock-api.js`、`scripts/build-lambda.js`、`infra/lib/`、`infra/config.js`、`infra/test/stacks.test.js`、`infra/bootstrap/github-oidc.yaml`、`.github/workflows/`（`deploy-aws.yml`、`test.yml`）、`test/helpers/aws-mocks.js`、2つの `package.json`
  - `ed864ed` からの差分を読んだもの：`README.md`、`config/topics.json`、`public/css/`、`public/team.html`、`scripts/build-mock.js`、`test/`
  - 差分がないことを確かめ、前の記録の文章を使ったもの：残りのファイル
- **Skimmed only**: `package-lock.json`、`infra/package-lock.json`（変更なし）
- **Left out**: `node_modules/`、`infra/node_modules/`、`infra/cdk.out/`、`dist-mock/`、`data/` の中身、AI-DLC の `.claude/` と `aidlc/`

### Packages Found
- `happiness-photo` — アプリ — JavaScript（ES モジュール） — Express のサーバーと、素の HTML・CSS・JS の画面
- `happiness-photo-infra` — 構成 — JavaScript — AWS CDK の3つのスタック

### Build System
- **Type**: npm。バンドルや変換はなし
- **Config Files**: `package.json`、`infra/package.json`、`infra/cdk.json`
- **Build Dependencies**: `infra/lib/app-stack.js` → `.lambda-build/`（`scripts/build-lambda.js` が `npm ci --omit=dev` で作る）

### APIs Discovered
- REST — `server/app.js` — ページ3つ、API 5つ、`GET /api/healthz`（Lambda だけ）
- 置き場 — `server/store.js`、`server/aws-store.js` — `add`、`list`、`get`、`readImage` の4つ。更新と削除はない
- モック — `mock/mock-api.js` — `config`、`qr`、`photos` の POST と GET

### Frameworks & Libraries
- express — 4.22.3 — サーバー
- @codegenie/serverless-express — 4.17.1 — Lambda とのつなぎ
- @aws-sdk の S3、DynamoDB、SSM — 3.1194.0 — 置き場と鍵。Bedrock の部品はない
- @vladmandic/face-api — 1.7.15 — ブラウザの中の表情の判定
- aws-cdk-lib — 2.279.0 — AWS の構成

### Test Coverage
- **Test Directories**: `test/`（72件）、`infra/test/`（13件）
- **Test Frameworks**: Node.js 標準のテストランナー
- **Coverage Config**: あり。`server/**` の行カバレッジ 80% 以上

### Code Quality Indicators
- **Linting**: なし
- **CI/CD**: `test.yml`、`deploy-aws.yml`、`pages-mock.yml`
- **Documentation**: `README.md`、`infra/README.md`、各ファイルの先頭の説明。よい

### Technical Debt Signals
- 記録を書きかえる方法がない（`server/aws-store.js` 175行目付近、`server/store.js` 94行目付近の返す値）
- 送信の二重の受付を見分けない（`server/app.js` の `POST /photos`）
- お題の上限 40文字が `server/app.js` と `mock/mock-api.js` に別々にある
- `infra/lib/data-stack.js` のコメントの項目の一覧に `topic` がない

## Handoff Summary
- **Intent-relevant finding**: 写真の受付は `server/app.js` の `POST /photos` で、確かめのあとに `store.add` を1回呼び、記録をそのまま 201 で返す。中央端末は `public/js/board.js` の `poll` で `after=${lastId}` より新しい番号だけを求めるので、**記録ができたあとに足した説明は届かない**。履歴も開いたときに1回読むだけで、出した1枚を書きかえない。
- **Risks / follow-up**:
  - Lambda も API Gateway も 15秒で切れる（`infra/lib/app-stack.js`）。Bedrock の待ち時間は、それより短く区切る必要がある。保存のあとに時間切れになると、送り直しで同じ写真が2枚残る。
  - 記録の書きかえを選ぶなら、2つの置き場、`toRecord`、テストの差し替え、画面への伝え方が要る。DynamoDB の権限は足りている。
  - Lambda に Bedrock の権限と部品がない。権限は `cdk deploy` だけで足せる（`HappinessPhoto*` のロールへの `iam:PutRolePolicy` があり、permissions boundary はない）。SQS や EventBridge などを使うなら `setup.sh` のやり直しが要る。
  - `infra/test/stacks.test.js` は Lambda の環境変数の名前が4つと完全に一致することを確かめる。環境変数を足すなら一緒に直す。
  - `topic` は `topics.json` にあるかを確かめていない。鍵を知る人が送った文がそのまま AI に渡りうる。
  - モデルが東京から呼べるか、推論プロファイルが要るかは、コードからは分からない。AWS で確かめる。
