# ビルドの手順 — 履歴、お題、点数発表の演出

## 用意するもの

- Node.js 22 以上。`npm ci` で依存を入れる（この作業で依存は増えていない）。

## ビルド

| 何を | コマンド |
|---|---|
| お試しページ | `npm run build:mock`（`dist-mock/` にできる） |
| Lambda の荷物 | `node scripts/build-lambda.js`（`.lambda-build/` にできる） |

画面の JS と CSS は、変換せずにそのまま配る。`infra/` は変えていないので、AWS の構成の確かめは要らない。

## 確かめ方

- どちらのコマンドも終了コード 0 で終わること。
- `.lambda-build/config/` に `topics.json` が入っていること。
- 手元で動かす：`EVENT_KEY=<16文字以上の鍵> npm start` のあと、表示された URL を開く。

## 困ったとき

- `build:mock` が「置きかえ元が見つかりません」で止まる：画面の JS を変えたとき、`scripts/build-mock.js` の置きかえの文字列も合わせる。
- お題が出ない：`config/topics.json` の書き方が壊れている。撮影と送信はそのまま使える。
