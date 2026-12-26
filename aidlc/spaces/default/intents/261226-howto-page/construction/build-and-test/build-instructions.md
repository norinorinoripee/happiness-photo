# ビルドの手順 — 遊び方の説明ページ

## 用意するもの

- Node.js 22 以上。リポジトリの直下と `infra/` で `npm ci`。部品は増えていない。AWS の鍵は要らない。

## ビルド

| 何を | コマンド |
|---|---|
| お試しページ | `npm run build:mock`（`dist-mock/` にできる） |
| Lambda の荷物 | `node scripts/build-lambda.js`（`.lambda-build/` にできる） |
| AWS の構成の組み立て | `infra/` で `npx cdk synth -q -c account=<仮の12桁> -c hostedZoneId=<仮> -c budgetEmail=<仮>` |

## 確かめ方

- どのコマンドも終了コード 0 で終わること。

## 困ったとき

- `test/build-mock.test.js` が「部品がない」で失敗する：`scripts/build-mock.js` のファイルの一覧に、足した JS を書く。
- `test/howto.test.js` が段階の名前や点数で失敗する：`config/glow.json` を変えたときは、`public/howto.html` の「ひかりかた」も同じに直す。
