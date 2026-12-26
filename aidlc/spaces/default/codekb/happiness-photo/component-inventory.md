# コンポーネントの一覧

外のライブラリの版は [technology-stack.md](technology-stack.md)、つながりの一覧は [dependencies.md](dependencies.md) にあります。

## 画面

### 撮影ページ
- **場所**：`public/team.html`、`public/js/team.js`
- **役目**：お題を出す、写真を撮る、縮める、判定する、点数を演出つきで見せる、送る、送り直す、履歴を出す、ひとことを頼んで出す
- **使うもの**：お題、履歴、ひとこと、光り方の部品、点数の演出、点数の計算、共通の見た目、face-api、アプリ本体の API

### 中央端末ページ
- **場所**：`public/board.html`、`public/js/board.js`
- **役目**：新しい写真を問い合わせ、1枚ずつ大きく出してから一覧の先頭に足す。あとからできたひとことを足す
- **使うもの**：ひとこと、光り方の部品、点数の演出、届いた写真の順番、共通の見た目、アプリ本体の API

### QR ページ
- **場所**：`public/qr.html`、`public/js/qr.js`
- **役目**：4チームの QR コードと、中央端末の URL を並べる
- **使うもの**：共通の見た目、アプリ本体の API

### お題
- **場所**：`public/js/topics.js`、`config/topics.json`、`server/app.js` の `loadTopics` と `parseTopic`
- **役目**：混ぜた順にお題を1つずつ出す。写真に付いてきたお題を確かめ、記録に残す
- **使うもの**：なし。お題の一覧は `GET /config` で渡る

### 履歴
- **場所**：`public/js/history.js`
- **役目**：自分のチームの写真を新しい順に6枚ずつ出し、押すと大きく見せる。画像は1枚ずつ順に読む
- **使うもの**：ひとこと。一覧の取り方と画像の場所は、撮影ページが渡す

### ひとこと
- **場所**：`public/js/comments.js`（画面）、`server/commenter.js`（AI を呼ぶ）、`server/app.js` の `addComment`
- **役目**：写真とお題を AI に見せて実況ふうのひとことを作り、3つの場所（スマホ、中央端末、履歴）に同じ言葉で出す。中央端末がひとことを待つ番号も決める
- **使うもの**：Bedrock（モデルは `infra/config.js` の `commentModelId`）、置き場、届いた写真の順番（`showMsFor`）

### 光り方の部品
- **場所**：`public/js/glow.js`、`public/css/glow.css`
- **役目**：点数から段階を選び、段階ごとの光り方を決める
- **使うもの**：なし。段階の表は呼び出す側が渡す

### 点数の演出
- **場所**：`public/js/effects.js`（見た目の一部は `glow.css`）
- **役目**：点数を「ひとけたずつ」発表し、決まった瞬間に星をはじけさせる。ハートと星、夜空と花火。途中で止める、失敗しても点数を出す
- **使うもの**：ブラウザの Canvas

### 届いた写真の順番
- **場所**：`public/js/board-feed.js`
- **役目**：最初の読み込みと新着を分け、新着を1枚ずつ出す。待ちが多いほど1枚の時間を短くする
- **使うもの**：なし。画面の処理は呼び出す側が渡す

### 点数の計算
- **場所**：`public/js/scoring.js`
- **役目**：顔ごとの「うれしい」の値から幸せ度を出す
- **使うもの**：なし

### 共通の見た目
- **場所**：`public/css/app.css`
- **役目**：3つの画面の色、文字、並べ方
- **使うもの**：なし

## サーバー

### アプリ本体
- **場所**：`server/app.js`
- **役目**：ページと API の経路、鍵の確認、入力の確かめ、エラーの返し方
- **使うもの**：置き場、ひとこと、設定ファイル、Express、qrcode

### 手元の置き場
- **場所**：`server/store.js`
- **役目**：写真と記録を `data/` に置く。書き込みは1件ずつ
- **使うもの**：ファイルシステム

### AWS の置き場
- **場所**：`server/aws-store.js`
- **役目**：写真を S3 に、記録と番号を DynamoDB に置く
- **使うもの**：S3、DynamoDB

### 手元の入口
- **場所**：`server/index.js`
- **役目**：環境変数を確かめ、サーバーを起動し、URL を表示する
- **使うもの**：アプリ本体

### Lambda の入口
- **場所**：`server/lambda.js`
- **役目**：鍵を SSM から読み、アプリを一度だけ作り、API Gateway のイベントに答える
- **使うもの**：アプリ本体、AWS の置き場、ひとこと、SSM、serverless-express

### 設定ファイル
- **場所**：`config/teams.json`、`config/glow.json`、`config/topics.json`
- **役目**：チームの名前、光り方の段階、お題を決める
- **使うもの**：なし

## 作る・配る

### モック
- **場所**：`mock/`、`scripts/build-mock.js`
- **役目**：本物の画面を使い、サーバーなしで試せる版を作る
- **使うもの**：`public/`、設定ファイル、face-api、qrcode

### Lambda の荷物作り
- **場所**：`scripts/build-lambda.js`
- **役目**：`server/`、`config/`、HTML、本番の依存だけを `.lambda-build/` に集める。face-api は除く
- **使うもの**：npm

### AWS の構成
- **場所**：`infra/bin/`、`infra/lib/`、`infra/config.js`、`infra/cdk.json`
- **役目**：Cert、Data、App の3つのスタックを作る
- **使うもの**：CDK、Lambda の荷物

### 最初の準備
- **場所**：`infra/bootstrap/`
- **役目**：OIDC と配る用のロール、CDK の準備、鍵と予算の宛先を、人が一度だけ用意する
- **使うもの**：AWS CLI、CDK

### GitHub Actions
- **場所**：`.github/workflows/`
- **役目**：テスト、AWS への配布、モックの公開
- **使うもの**：テスト、AWS の構成、Lambda の荷物作り、モック

### テスト
- **場所**：`test/`、`infra/test/`
- **役目**：計算、演出の進み方、写真の順番、お題、履歴、ひとこと、サーバー、置き場、モック作り、CDK のテンプレートを確かめる
- **使うもの**：Node.js 標準のテストランナー

### 応答の言語の確かめ
- **場所**：`scripts/hooks/ja-reply-check.py`
- **役目**：開発で使う AI の応答が日本語かを確かめる。アプリの動きには関わらない
- **使うもの**：Python の標準ライブラリ
