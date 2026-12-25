# 単体テストの手順 — 履歴、お題、点数発表の演出

## テストの道具

- Node.js 22 標準のテストランナー（`node --test`）と `node:assert/strict`。追加の道具は入れない。
- DOM と canvas は Node.js では動かないので、計算と順番の決まりを DOM に触らない関数に分けてテストする。

## 動かし方（リポジトリの直下で、書いてあるとおりに）

この作業で足す・変えるテストだけを動かすコマンド：

```bash
node --test test/topics.test.js test/history.test.js test/effects.test.js test/board-feed.test.js test/app.test.js test/store.test.js test/aws-store.test.js test/build-mock.test.js
```

## 期待するカバレッジ

- `server/` の行カバレッジ 80% 以上（team.md）は、Build and Test が `npm run test:coverage` で全体のテストから確かめる。
- 画面の JS は測る対象に入れない（team.md）。見た目と動きは、本物のブラウザ（Chromium）で開いて確かめる。

## 差し替え（モック）の作り方

- S3 と DynamoDB は、今ある `test/helpers/aws-mocks.js` を使う。ネットワークにはつながない。
- 履歴の画像の読み込みは、終わる時を手で決められる関数に差し替え、同時に読む数を数える。
- お題の順番は、決まった数を返す乱数に差し替える。

## テストのデータ

- お題は本物の `config/topics.json` を読む。壊れた設定の確かめは、一時フォルダの写しを書きかえる。
- 写真は数バイトの JPEG と、`{ id, team, score }` だけの小さな記録を使う。
