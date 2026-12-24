# 単体テストの手順 — 光り方の強化

## テストの道具

- Node.js 22 標準のテストランナー（`node --test`）と `node:assert/strict`。追加の道具は入れない。
- 画面の部品（DOM、canvas）は Node.js では動かないので、計算と順番の決まりを DOM に触らない関数に分けてテストする。

## 動かし方（リポジトリの直下で、書いてあるとおりに）

この作業で足す・変えるテストだけを動かすコマンド：

```bash
node --test test/glow.test.js test/effects.test.js test/board-feed.test.js test/build-mock.test.js
```

## 期待するカバレッジ

- `server/` は変えない。行カバレッジ 80% 以上（team.md）は、Build and Test が `npm run test:coverage` で確かめる。
- 画面の JS は測る対象に入れない（team.md）。見た目と動きは、本物のブラウザ（Chromium）で開いて確かめる。

## 差し替え（モック）の作り方

- 中央端末の順番のテストは、「大きく出す」と「一覧に足す」を、呼ばれた順を記録する関数に差し替える。時間は待たない。
- お試しページのテストは、一時フォルダに `scripts/build-mock.js` で作り、終わったら消す。ネットワークにはつながない。

## テストのデータ

- 段階の設定は本物の `config/glow.json` を読む。
- 写真は `{ id, team, score }` だけの小さな記録を使う。
