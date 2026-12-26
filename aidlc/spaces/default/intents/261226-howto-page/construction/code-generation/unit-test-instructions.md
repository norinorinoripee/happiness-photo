# 単体テストの手順 — 遊び方の説明ページ

## テストの道具

- Node.js 22 標準のテストランナー（`node --test`）と `node:assert/strict`。道具は足さない。

## 動かし方（リポジトリの直下で、書いてあるとおりに）

この作業で足すテストと、関係するテストだけを動かすコマンド：

```bash
node --test test/howto.test.js test/build-mock.test.js test/app.test.js
```

## 期待するカバレッジ

- `server/` の行カバレッジ 80% 以上（team.md）は、Build and Test が `npm run test:coverage` で確かめる。
- 説明ページの見た目は、本物のブラウザ（Chromium）で確かめる。

## 差し替え（モック）の作り方

- 差し替えはしない。本物のアプリを空いているポートで動かして、ページを取りに行く。

## テストのデータ

- 写真の置き場には、テストごとの一時フォルダを使う。
