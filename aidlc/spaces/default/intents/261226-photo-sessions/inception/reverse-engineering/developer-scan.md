# コードの調べ（photo-sessions）

## Developer Code Scan Results

対象は `ef4bcc7a90b3852afc50b3e802e321e675bed136` です。前の記録（`080a622`）からの差分は7ファイルで、鍵なしの説明ページ `/asobikata` を足しただけです。依存、構成、置き場、API に変更はありません。

### Scan Coverage

- **Analyzed deeply**:
  - `./`（変わっていないファイルは、差分がないことを根拠に前の記録を引き継ぎ）
  - 差分の7ファイル：`README.md`、`mock/index.html`、`public/howto.html`、`public/qr.html`、`scripts/build-mock.js`、`server/app.js`、`test/howto.test.js`
  - 読み直し：`server/store.js`、`server/aws-store.js`、`server/app.js`、`public/js/board.js`、`board-feed.js`、`comments.js`、`team.js`、`history.js`、`outbox.js`、`mock/mock-api.js`、`scripts/build-mock.js`
  - 関わる部分だけの読み直し：`infra/lib/data-stack.js`、`infra/lib/app-stack.js`、`test/helpers/aws-mocks.js`、`.github/workflows/deploy-aws.yml`
- **Skimmed only**:
  - `package-lock.json`、`infra/package-lock.json`（差分がないことだけ）
- **Left out**:
  - `node_modules/`、`infra/node_modules/`（CDK の `grantReadWriteData` の中身だけは、定義のファイル1つで確かめた）
  - `infra/cdk.out/`、`.lambda-build/`、`dist-mock/`、`data/`
  - `.claude/`、`aidlc/`

### Packages Found

- `happiness-photo` — Web アプリ — JavaScript — 画面、サーバー、モック、テスト
- `infra` — CDK のアプリ — JavaScript — AWS の構成

### Build System

- **Type**: npm。画面のバンドルはなし
- **Config Files**: `package.json`、`infra/package.json`、`infra/cdk.json`
- **Build Dependencies**: `infra` → `.lambda-build/`（`scripts/build-lambda.js`）

### APIs Discovered

- ページ — `server/app.js` — 4（増えたのは鍵なしの `GET /asobikata`）
- REST — `server/app.js` — 7（`/api/healthz` を含む。変更なし）
- モック — `mock/mock-api.js` — `config`、`qr`、`photos`（POST、GET）、`photos/<番号>/comment` の5つだけ。ほかは 404

### Frameworks & Libraries

- 変更なし。Express 4.22.3、face-api 1.7.15、AWS SDK 3.119x、CDK 2.279.0

### Test Coverage

- **Test Directories**: `test/`、`infra/test/`
- **Test Frameworks**: Node.js 標準のテストランナー。`test/howto.test.js`（4件）が増えた
- **Coverage Config**: あり。`server/**` で行 80%

### Code Quality Indicators

- **Linting**: なし
- **CI/CD**: `.github/workflows/`。変更なし
- **Documentation**: `README.md` のページの表に説明ページを追加済み

### Technical Debt Signals

- 中央端末と履歴には、並べたものを空に戻す処理がない
- 開いたままの画面を新しくさせる仕組みがない
- `TODO`、`FIXME`、`HACK` はない

## Handoff Summary

- **Intent-relevant finding**: 「回」を表すものは、記録、API、画面のどこにもない。記録は `pk="photo"`、`sk=番号` で、`list({ after })` は番号だけで絞る（`server/aws-store.js` の `list`、`server/store.js` の `list`）。中央端末も履歴も `GET /photos?after=` の全部を使う。
- **Risks / follow-up**:
  - 番号は回をまたいで続ける必要がある。`board.js` の `lastId` は大きい方にだけ進み、`known` は番号で覚える。番号を1に戻すと、開いたままの中央端末に新しい写真が出ない。
  - 今の回を、数え上げの項目（`pk="counter"`、`sk=0`）に置くと消える。`claimNumber` が写真のたびに `{ pk, sk, n }` だけで `Put` し直すため。別の項目にする。`sk` は数値に限る。
  - 前の記録には回の項目がない。ないときの扱い（例：第一回とみなす）を決める必要がある。`claimNumber` の書く一覧と `toRecord` の返す一覧の両方に足さないと、画面に届かない。
  - 今の回は `config` では途中の切りかえが伝わらない（画面は最初に1回読むだけ）。`GET /photos` の返事に足すなら、古い画面は `photos` しか見ないので壊れない。新しい JS が古い API と話す間は、その項目がない場合にも動く必要がある（配る順は、部品の S3 → Lambda）。
  - 中央端末を新しい回に変えるとき、一覧、`count`、`known`、`captions`、`waiter` のほか、`board-feed.js` の `queue` と大きく出している最中の写真も片づけないと、前の回の写真があとから一覧に入る。
  - 送れなかった写真（`outbox.js`）は、回が変わったあとに送られることがある。撮ったときの回にするか、受け付けたときの回にするかを決める必要がある。今の受付は知らない項目を捨てるので、画面が回を送っても古いサーバーでは残らない。
  - 履歴は開いたときに1回だけ読む。開いたままの撮影ページに、回が変わったことを伝える経路は、送信の返事と新しい問い合わせだけ。
  - Lambda には表の読み書き（`PutItem`、`UpdateItem`、`Query`、`DeleteItem` など）がもうあるので、同じ表に置くなら `infra/` の変更はいらない。索引や別の表を足すなら必要。
  - 鍵は全員で共通で、進行役だけの権限はない。回を進める操作は、鍵の URL を知る人なら誰でも呼べる。二度押しで回が2つ進まないようにする必要もある。
  - モックは新しい経路に 404 を返す。`mock-api.js` にも足す。`JS_PATCHES` の行（`match`、`apiBase`、`photoUrl` の `return`、`qr.js` の `fetch`）は、文字を変えるとモック作りとテストが止まる。
  - `test/helpers/aws-mocks.js` は、決まった形の Query、条件、`SET` だけに答える。新しい書き方をするなら広げる。
