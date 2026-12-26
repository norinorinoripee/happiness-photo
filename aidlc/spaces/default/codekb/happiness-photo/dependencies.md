# 依存関係

ライブラリの版は [technology-stack.md](technology-stack.md) にあります。

## コードのつながり

```mermaid
flowchart TD
  team["team.js"] --> glow["glow.js"]
  team --> scoring["scoring.js"]
  team --> effects["effects.js"]
  team --> topics["topics.js"]
  team --> history["history.js"]
  board["board.js"] --> glow
  board --> effects
  board --> feed["board-feed.js"]
  team --> comments["comments.js"]
  board --> comments
  team --> outbox["outbox.js"]
  history --> comments
  comments --> feed
  kanri["kanri.js"] --> kanrikey["kanri-key.js"]
  app --> sessions["server/sessions.js"]
  store --> sessions
  awsstore --> sessions
  index["server/index.js"] --> app["server/app.js"]
  lambda["server/lambda.js"] --> app
  lambda --> awsstore["server/aws-store.js"]
  app --> store["server/store.js"]
  app --> commenter["server/commenter.js"]
  lambda --> commenter
  bin["infra/bin/app.js"] --> build["infra/lib/build.js"]
  build --> cert["cert-stack.js"]
  build --> data["data-stack.js"]
  build --> appstack["app-stack.js"]
  build --> conf["infra/config.js"]
  appstack --> conf
```

文字での説明：撮影ページは光り方、演出、点数、お題、履歴、ひとこと、送れなかった写真の列の部品を、中央端末は光り方、演出、写真の順番、ひとことの部品を使います。`effects.js` は両方の画面で共通です。2つの入口は同じアプリ本体を使い、Lambda の入口だけが AWS の置き場を渡します。アプリ本体と2つの置き場は、セッションの決まり（`sessions.js`）を共有します。CDK の入口は3つのスタックを組み立てます。循環する依存はありません。`qr.js` はほかの JS を読みません。

## import ではないつながり

| 使う側 | 頼っているもの |
|---|---|
| `team.js` | 実行時に `/vendor/face-api/` から読む JS とモデル |
| `team.js`、`board.js` | `glow.css` のクラスの名前 `glow-level-0`〜`3`、`glow-wait` と `--glow-color`（`history.js` は `--glow-color` だけ） |
| `effects.js` | `glow.css` のクラスの名前 `digit-box`、`is-set`、`is-counting`、`is-revealed`、`effect-canvas`、`effect-front`、`effect-night`、`is-night` |
| `effects.js` | `app.css` の `is-caption`（発表の途中の一文） |
| `team.js` | `team.html` の要素の id。お題、履歴、ひとことの要素だけは、なくても動く |
| `build-mock.js` | `public/js/` のファイルの名前と特定の行の文字。4つの HTML の名前と、説明ページ以外の中の決まった文字（`qr.html` の `href="/asobikata"` も） |
| `kanri.js` | `server/app.js` の `toAdminSession` が返す `qrUrl` と `boardUrl`（そのまま使う） |
| `team.js`、`board.js`、`qr.js` | URL の道の形 `/e/<鍵>/…`。クエリ文字列は見ない |
| `team.js`、`board.js` | 返事の `session`（なければ、開いているとみなす）。`team.js` は 409 の `code: "closed"` も |
| `test/app.test.js`、`test/lambda.test.js` | `qrUrl` から鍵を取り出す（URL が `/qr` で終わること） |
| `howto.html` | `config/glow.json` の段階の名前と境目、`team.html` のボタンの名前（文で書き写している。`test/howto.test.js` がずれを見つける） |
| `infra/lib/app-stack.js` | `build-lambda.js` が作る `.lambda-build/` |
| `comments.js` を使う画面 | `app.css` のクラスの名前 `<先頭>-comment`、`<先頭>-clear`（先頭は `history`、`board`、`board-show`）と `has-comment`、`with-comment` |
| `deploy-aws.yml` | App スタックの出力 `AssetsBucketName`、`DistributionId` |
| CDK と `github-oidc.yaml`、`setup.sh` | ドメイン、リポジトリの名前、CDK の識別子。同じ値を複数の場所に書いている |

## アプリと構成の分け方

`package.json` は2つに分かれています。CDK が Lambda の荷物に入らないようにするためです。face-api はアプリの依存にありますが、ブラウザで使うものなので、荷物からは最後に除きます。

AWS の部品は `@aws-sdk/client-s3`、`client-dynamodb`、`client-ssm`、`client-bedrock-runtime`、`lib-dynamodb` です。Lambda の荷物は `package-lock.json` から `npm ci --omit=dev` で作るので、足すときは `package.json` と `package-lock.json` の両方を直します。

## 外のサービス

| サービス | 使うとき | 入り方 |
|---|---|---|
| S3、DynamoDB、SSM | 本番の実行中 | Lambda のロール。対象は写真の `photos/*`、記録の表、鍵のパラメータだけ |
| Bedrock | ひとことを作るとき | Lambda のロール。推論プロファイル1つと、東京・大阪のモデルだけ |
| CloudFormation などの AWS | 配るとき | GitHub の OIDC で借りるロール。`main` からだけ |
| Route 53 の既存のホストゾーン | 配るとき | CDK が ID で参照 |
| GitHub Pages | モックの公開 | GitHub Actions |

画面は外部の CDN や外部の API を使いません。判定モデルも自分の場所から配ります。サーバーも AWS の外は呼びません。AI は AWS の中の Bedrock だけです。
