# コードの調べ（line-camera-fix）

## Developer Code Scan Results

コミット `a10d0a607217614507b05e228b0111b53402cca2` を対象にしました。前の記録（`ef4bcc7`）からの差分は 28 ファイルで、中身はセッションの管理です。変わっていないファイルは、差分がないことを根拠に前の記録を使いました。テストとビルドは動かしていません。

### Scan Coverage

- **Analyzed deeply**:
  - `./`（前の記録と、`git diff ef4bcc7 HEAD -- . ':!aidlc'` の全部）
  - 読み直したもの：`server/app.js`、`server/sessions.js`、`server/store.js`、`server/aws-store.js`、`public/js/kanri.js`、`public/js/kanri-key.js`、`public/js/qr.js`、`public/kanri.html`、`public/team.html`、`scripts/build-mock.js`、`test/helpers/aws-mocks.js`、`public/js/team.js` の変わった所と撮影の入口、URL の形を確かめているテスト
- **Skimmed only**:
  - `package-lock.json`、`infra/package-lock.json`（差分がないことだけ）
- **Left out**:
  - `node_modules/`、`dist-mock/`、`infra/cdk.out/`、`.lambda-build/`、`data/`（作られるもの）
  - `.claude/`、`aidlc/`（AI-DLC のもの）

### Packages Found

- アプリ（`package.json`）— Web アプリ — JavaScript — 画面と Express のサーバー
- 構成（`infra/package.json`）— CDK — JavaScript — AWS の構成

### Build System

- **Type**: npm。画面のバンドルはなし
- **Config Files**: `package.json`、`infra/package.json`、`infra/cdk.json`
- **Build Dependencies**: `infra` → `scripts/build-lambda.js` が作る `.lambda-build/`。依存の追加はなし

### APIs Discovered

- ページ — `server/app.js` — 5つ（`/kanri` が増えた）
- セッションの API — `server/app.js` の `/api/e/:key` — 6つ。返事に `session`、閉じたセッションへの送信に 409 が増えた
- 管理の API — `server/app.js` の `/api/kanri` — 5つ（新しい）
- 動いているかの確かめ — `/api/healthz` — 1つ

### Frameworks & Libraries

前の記録から変わりません（Express 4.22.3、face-api 1.7.15、qrcode 1.5.4 など）。

### Test Coverage

- **Test Directories**: `test/`、`infra/test/`
- **Test Frameworks**: Node.js 標準のテストランナー
- **Coverage Config**: あり。`server/**` で 80%。画面の JS は対象外

### Code Quality Indicators

- **Linting**: なし
- **CI/CD**: `.github/workflows/`（差分なし）
- **Documentation**: `README.md` と `infra/README.md` にセッションの管理の説明が入った

### Technical Debt Signals

- `<元>/e/<鍵>` を、`server/app.js` の `toAdminSession` と `/qr` が別々に組み立てている
- `public/js/team.js` は 540行で、撮影、判定、送信、セッションの状態を1つで扱う
- `TODO`、`FIXME`、`HACK` は増えていない

## Handoff Summary

- **Intent-relevant finding**: URL を作るのは `server/app.js` の2か所だけです。`toAdminSession`（259〜263行）が `qrUrl` と `boardUrl` を、`/api/e/:key/qr`（379〜391行）が `items[].url` と QR を作ります。`kanri.js` の `copyUrl` と `qr.js` は、受け取った URL をそのまま使います。どのページも `location.pathname` だけを見るので、`?openExternalBrowser=1` が付いても動きます。撮影の入口は `team.html` の `#camera-input`（`capture="environment"`）だけで、カメラを開くかはブラウザしだいです。アプリの中のブラウザを見分ける処理も、案内もありません。
- **Risks / follow-up**:
  - コピーする URL は QR ページのものです。`toAdminSession` の `qrUrl` を変えると、「QR を開く」と多くのテスト（`test/app.test.js` 457行の `keyOf`、500行、`test/lambda.test.js` 155行）も変わります。`copyUrl` で足せば、コピーする文字だけが変わります。
  - QR の URL を変えると、`test/app.test.js` の 87、266、267、278行と `test/lambda.test.js` の 143行が失敗します。QR ページで見せるリンクの文字も同じ値なので、長くなります。
  - 「中央端末」の `boardUrl` は、中央端末のタブレットに送る URL です。目的の (1) には入っていないので、付けるかどうかを要件で決めます。
  - 撮影ページの `#message` は `say` が次々に上書きします。案内には別の要素が要ります。新しい JS を作るなら `build-mock.js` の一覧に足します。
  - `build-mock.js` の `JS_PATCHES` は、`team.js`、`board.js`、`qr.js` の `match`、`apiBase`（`qr.js` は `fetch` の行）、画像の場所、face-api の場所の行に頼っています。1文字でも変えるとモック作りが止まります。
  - 前に配った QR には指定が付きません。`openExternalBrowser` は LINE のための指定なので、ほかのアプリでは (2) の案内が頼りです。
  - 12月28日〜1月2日は `main` にマージしない決まりです（`infra/README.md`）。
