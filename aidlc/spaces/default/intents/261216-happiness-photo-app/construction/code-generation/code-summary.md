# コード生成のまとめ（Code Summary）

## 作ったファイル・変えたファイル

- 土台：`package.json`、`package-lock.json`、`.env.example`、`config/teams.json`、`config/glow.json`、`data/.gitignore`
- サーバー：`server/store.js`（保存）、`server/app.js`（ページと API）、`server/index.js`（起動）
- 画面：`public/team.html`・`public/js/team.js`（撮影）、`public/board.html`・`public/js/board.js`（中央端末）、`public/qr.html`・`public/js/qr.js`（QR）、`public/js/scoring.js`（点数）、`public/js/glow.js`（光り方）、`public/css/app.css`、`public/css/glow.css`
- テスト：`test/store.test.js`、`test/scoring.test.js`、`test/glow.test.js`、`test/app.test.js`
- 説明：`README.md`
- `.gitignore` と `.gitattributes` は変えていない。

## 実装で決めたこと

- 表情の判定は `@vladmandic/face-api` の `dist/face-api.esm.js` とモデル（`tinyFaceDetector`、`faceExpressionNet`）を自分のサーバーの `/vendor/face-api/` から配る。モバイル回線で軽いものを選んだ。（FR2、NFR2）
- 鍵なしで配るのは画面の部品と face-api だけ。ページと API は、すべて鍵を確かめる。比べる時間が一定になる方法で比べる。（NFR4）
- 記録の `id` は1から増える整数。中央端末は `after` でそれより新しい写真だけを受け取る。（FR4）
- 保存は1件ずつ順番に、一時ファイルに書いてから置き換える。`photos.json` が壊れていたら、黙って捨てずに起動を止める。（FR5、NFR1）
- 写真の API は、チーム・点数・画像（data URL の形、base64、JPEG の先頭の印、5MB まで）を確かめ、合わなければ 400 と理由を返す。（FR1.1、FR2）
- `EVENT_KEY` は16文字以上で、英数字と `-` `_` だけを許す。
- QR の URL は問い合わせてきたアドレスから作る。HTTPS の前段の後ろでも正しくなるよう `trust proxy` を有効にした。

## テストの結果

- `npm test`：16件中16件成功、失敗0件（約0.4秒）。
- 内訳：点数4件、光り方3件、保存4件、API 5件。手順書の12件すべてと、境目とエラーの追加テスト4件。
- テストとは別に、サーバーを起動して face-api の本体・モデル・画面の部品・QR ページが返ることと、鍵がない・短いときに起動しないことを確かめた。

## 書いたが、このステージで動かしていないテスト・確かめ方

- 画面の動き（カメラ、表情の判定、光る見た目）の単体テストは書いていない。ブラウザの中でしか動かないため（計画の Step 10）。
- 実際のスマホと中央端末での確かめ、NFR1・NFR2 の30分テストは未実施。手順は README にあり、Build and Test で行う。

## 計画からずれたところ

- `test` のスクリプトを `node --test test/` から `node --test "test/**/*.test.js"` に変えた。Node 22.23 では前者がフォルダを1つのファイルとみなして失敗したため。実行するコマンド `npm test` と、テストの範囲は変わらない。
- QR の API の返り値に `boardUrl`（中央端末の URL）を、撮影ページに「ページを よみこみなおす」ボタンを足した。どちらも保存するデータの項目ではない。
- 途中のコミットに `node_modules/` が入ってしまったため、追跡から外した。リポジトリの `.gitignore` は変えず、この作業環境の除外設定（`.git/info/exclude`）だけで外している。
