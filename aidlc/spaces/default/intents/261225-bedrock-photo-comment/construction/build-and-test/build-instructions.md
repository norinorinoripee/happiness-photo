# ビルドの手順 — 写真のひとこと（Bedrock）

## 用意するもの

- Node.js 22 以上。リポジトリの直下と `infra/` で `npm ci`（`@aws-sdk/client-bedrock-runtime` が1つ増えた）。
- AWS の鍵は要らない。

## ビルド

| 何を | コマンド |
|---|---|
| お試しページ | `npm run build:mock`（`dist-mock/` にできる） |
| Lambda の荷物 | `node scripts/build-lambda.js`（`.lambda-build/` にできる） |
| AWS の構成の組み立て | `infra/` で `npx cdk synth -q -c account=<仮の12桁> -c hostedZoneId=<仮> -c budgetEmail=<仮>`（Lambda の荷物を作ったあと） |

## 確かめ方

- どのコマンドも終了コード 0 で終わること。
- `node --test infra/test/stacks.test.js` が通ること（権限と環境変数の確かめ）。

## 困ったとき

- 組み立てが「jp. で始まっていません」で止まる：`infra/config.js` の `commentModelId` を `jp.` で始まる名前か、空文字にする。
- 手元のサーバーではひとことは出ない（AWS の鍵を使わないため）。お試しページで見本が見られる。
