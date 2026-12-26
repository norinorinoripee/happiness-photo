# 単体テストの手順 — セッションの管理

## テストの道具

- Node.js 22 標準のテストランナー（`node --test`）と `node:assert/strict`。道具は足さない。

## 動かし方（リポジトリの直下で、書いてあるとおりに）

この作業で足すテストと、関係するテストだけを動かすコマンド：

```bash
node --test test/sessions.test.js test/aws-store.test.js test/store.test.js test/app.test.js test/lambda.test.js test/outbox.test.js test/kanri-key.test.js
```

## 期待するカバレッジ

- `server/` の行カバレッジ 80% 以上（team.md）は、Build and Test が `npm run test:coverage` で確かめる。
- 画面の動きは、本物のブラウザ（Chromium）で確かめる。

## 差し替え（モック）の作り方

- AWS は `test/helpers/aws-mocks.js` のメモリの差し替えを使う。トランザクションの「確かめるだけ」の条件も扱えるようにする。
- サーバーは本物のアプリを空いているポートで動かす。

## テストのデータ

- 写真の置き場には、テストごとの一時フォルダを使う。
- セッションの鍵は、テスト用に決めた値を置き場に先に入れておく。本物の鍵や URL は使わない。
