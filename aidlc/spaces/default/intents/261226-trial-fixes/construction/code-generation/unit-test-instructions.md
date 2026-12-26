# 単体テストの手順 — 試しで見つかった7つの修正

## テストの道具

- Node.js 22 標準のテストランナー（`node --test`）と `node:assert/strict`。道具は足さない。

## 動かし方（リポジトリの直下で、書いてあるとおりに）

この作業で足す・変えるテストだけを動かすコマンド：

```bash
node --test test/outbox.test.js test/effects.test.js test/build-mock.test.js
```

## 期待するカバレッジ

- `server/` の行カバレッジ 80% 以上（team.md）は、Build and Test が `npm run test:coverage` で確かめる。この作業では `server/` を変えない。
- 画面の JS は測る対象に入れない（team.md）。見た目と動きは、本物のブラウザ（Chromium）で確かめる。

## 差し替え（モック）の作り方

- 送信は、写真ごとに成功か失敗を決められる小さな関数に差し替える。通信の失敗は `TypeError`、サーバーに断られたときはふつうの `Error` にする。

## テストのデータ

- 写真の代わりに短い文字（A、B、C）を使う。
