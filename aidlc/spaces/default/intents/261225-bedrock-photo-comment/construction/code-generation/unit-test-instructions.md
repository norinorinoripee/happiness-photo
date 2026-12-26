# 単体テストの手順 — 写真のひとこと（Bedrock）

## テストの道具

- Node.js 22 標準のテストランナー（`node --test`）と `node:assert/strict`。テストのための道具は足さない。
- DOM は Node.js では動かないので、画面の決まりは DOM に触らない関数に分けてテストする。

## 動かし方（リポジトリの直下で、書いてあるとおりに）

この作業で足す・変えるテストだけを動かすコマンド：

```bash
node --test test/commenter.test.js test/comments.test.js test/history.test.js test/app.test.js test/store.test.js test/aws-store.test.js test/lambda.test.js test/build-mock.test.js
```

AWS の構成のテスト：

```bash
node --test infra/test/stacks.test.js
```

## 期待するカバレッジ

- `server/` の行カバレッジ 80% 以上（team.md）は、Build and Test が `npm run test:coverage` で全体のテストから確かめる。
- 画面の JS は測る対象に入れない（team.md）。見た目と動きは、本物のブラウザ（Chromium）で開いて確かめる。

## 差し替え（モック）の作り方

- Bedrock は、`send(command, options)` を持つ小さな差し替えにする。決めた返事、エラー、時間切れを返す。本物の AWS にはつながない。
- DynamoDB と S3 は `test/helpers/aws-mocks.js` を使い、記録の書きかえ（`UpdateCommand`）を足す。
- サーバーのテストでは、AI を呼ぶ部品ごと差し替え、呼ばれた回数を数える。

## テストのデータ

- 写真は数バイトの JPEG。ひとことは短い決まった文。`<b>` を含む文と、61文字の文も使う。
