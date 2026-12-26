# 単体テストの手順 — アプリの中で開いたときのカメラと、ページが落ちる件

## テストの道具

- Node.js 22 標準のテストランナー（`node --test`）と `node:assert/strict`。道具は足さない。

## 動かし方（リポジトリの直下で、書いてあるとおりに）

この作業で足すテストと、関係するテストだけを動かすコマンド：

```bash
node --test test/device.test.js test/app.test.js test/lambda.test.js test/build-mock.test.js
```

## 期待するカバレッジ

- `server/` の行カバレッジ 80% 以上（team.md）は、Build and Test が `npm run test:coverage` で確かめる。
- 画面の動きと GPU のメモリは、本物のブラウザ（Chromium）で確かめる。

## 差し替え（モック）の作り方

- `sessionStorage` は、`Map` で作った小さな部品に差し替える。使えないときの確かめでは、エラーを投げる部品にする。

## テストのデータ

- 写真の置き場には、テストごとの一時フォルダを使う。User-Agent は、公開されている形に合わせて書いた文字。
