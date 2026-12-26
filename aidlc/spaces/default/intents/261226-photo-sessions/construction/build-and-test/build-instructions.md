# ビルドの手順 — セッションの管理

## 用意するもの

- Node.js 22 以上。リポジトリの直下と `infra/` で `npm ci`。部品は増えていない。AWS の鍵は要らない。

## ビルド

| 何を | コマンド |
|---|---|
| お試しページ | `npm run build:mock`（`dist-mock/` にできる。管理の画面は入らない） |
| Lambda の荷物 | `node scripts/build-lambda.js`（`.lambda-build/` にできる） |
| AWS の構成の組み立て | `infra/` で `npx cdk synth -q -c account=<仮の12桁> -c hostedZoneId=<仮> -c budgetEmail=<仮> -c lambdaBuildDir=test/fixtures/lambda` |

## 確かめ方

- どのコマンドも終了コード 0 で終わること。

## 困ったとき

- お試しページのビルドが「置きかえ元が見つかりません」で止まる：`team.js` などの URL を読む行を変えたとき。`scripts/build-mock.js` の `JS_PATCHES` を合わせる。
- テストの差し替えが「知らない条件」で止まる：DynamoDB の条件の書き方を増やしたとき。`test/helpers/aws-mocks.js` に足す。
