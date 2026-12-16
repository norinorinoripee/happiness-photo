# テストの結果（Test Results）

実施日：2026-12-16。実施した場所：この作業環境（Linux、Node.js 22.23.5、npm 10.9.9、Chromium は Playwright で操作）。

## ビルド

- コマンド：`npm ci`
- 結果：成功（終了コード 0、脆弱性 0 件）
- 構文チェック：`node --check` で `server/*.js` と `public/js/*.js` の全ファイルを確かめ、エラー 0 件

## 単体テスト

- コマンド：`npm test`（`unit-test-instructions.md` の1つだけのコマンド。1回だけ実行）
- 実行した場所：Node.js
- 結果：16件中、成功 16、失敗 0、スキップ 0（約0.4秒）

| ファイル | 件数 | 結果 | 確かめた要件 |
|---|---|---|---|
| `test/scoring.test.js` | 4 | すべて成功 | FR2、FR2.1、FR2.2 |
| `test/glow.test.js` | 3 | すべて成功 | FR3、FR3.1、FR4.1 |
| `test/store.test.js` | 4 | すべて成功 | FR5、FR4 |
| `test/app.test.js` | 5 | すべて成功 | FR1.1、FR2、FR3.1、FR4、NFR4 |

- カバレッジ：測っていない。`poc` と Minimal のため下限がなく、測る設定もない。

## 実際のブラウザでのスモークテスト

- スクリプト：`browser-smoke.cjs`（このフォルダ）
- 実行した場所：実際のブラウザエンジン（Chromium、Playwright で操作、ヘッドレス、WebGL はソフトウェア描画）。スマホの画面の大きさ（390×844）で開いた。スマホの実機ではない。
- サーバー：`EVENT_KEY=<確かめ用の鍵> PORT=3100 DATA_DIR=<一時フォルダ> node server/index.js` で起動し、終わったら止めて、確かめ用のデータを消した。
- 画像：顔のない画像はブラウザの中で作った無地の JPEG。顔の写った画像は `@vladmandic/face-api` に入っている見本の写真 `demo/sample6.jpg`。
- 結果：11件中、成功 11、失敗 0

| 確かめたこと | 結果 | 要件 |
|---|---|---|
| 表情の判定の AI が自分のサーバーから読み込まれる | 成功 | FR2、NFR2 |
| URL のチーム（チーム2）が表示される | 成功 | FR1.1 |
| 顔がないと「顔が見つからなかったよ。もう一回撮ってね」と出る | 成功 | FR2.1 |
| その案内のあと、すぐ次の撮影ができる | 成功 | FR2.1、NFR1 |
| 笑顔の写真が高い点数になる（100点） | 成功 | FR2 |
| 点数に応じた光り方になる（`glow-level-3`「まぶしい」） | 成功 | FR3 |
| 中央端末へ送れる | 成功 | FR4 |
| 中央端末の一覧に、操作しなくても写真が出る | 成功 | FR4 |
| 中央端末にスマホと同じ点数が出る | 成功 | FR4 |
| 中央端末でも同じ段階で光る | 成功 | FR4.1 |
| 鍵が違うと 404 になる | 成功 | NFR4 |

画面の写し：`team-smoke.png`（撮影ページ）、`board-smoke.png`（中央端末）。

### 表情の判定の見本調べ

スモークテストの前に、見本の写真6枚を同じ判定にかけた（Chromium、WebGL）。笑顔の顔は happy が 0.97〜1.00、無表情の顔は neutral が高く happy が低かった。

- `sample6.jpg` は1枚の中に happy 1.00 の顔と neutral 1.00 の顔が両方あり、笑顔と無表情の区別がついている（FR2）。
- 最高点を使うので、その写真の点数は 100 点になる（FR2.2）。
- `sample2.jpg` は2つの顔がどちらも sad と判定され、1点だった。不具合ではなく、AI の判定のとおりの点数。

## 確かめていないこと

- スマホの実機とモバイル回線での動き、4チームで30分間続けたときに中断しないこと（NFR1、NFR2 の合格条件）。この作業環境には実機とモバイル回線がないため。手順は README の「本番前の30分テスト」にある。1月2日の前に人が行う。

## Target Verification Matrix

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| TC-STRATEGY-1 | `code-generation-plan.md` › Testing Contract › obligations.strategy_volume[0] | 要件ごとに確かめるテストが1つ以上ある | 単体テストのある要件：FR1.1、FR2、FR2.1、FR2.2、FR3、FR3.1、FR4、FR4.1、FR5、NFR4。FR1 はスモークテスト（Chromium）で確かめた。NFR1・NFR2 は実機の30分テスト、NFR3 は作るものがない | `npm test` の出力、`browser-smoke.cjs` の出力（このファイル） | build-and-test | Met |
| TC-STRATEGY-2 | `code-generation-plan.md` › Testing Contract › obligations.strategy_volume[1] | 部品ごとにうまくいく場合の単体テストが1つ以上ある | 保存、点数、光り方、サーバー API のそれぞれにある。画面（撮影・中央端末）はスモークテストで確かめた | `npm test`（16件成功）、`browser-smoke.cjs`（11件成功） | build-and-test | Met |
| TC-SCOPE-1 | `code-generation-plan.md` › Testing Contract › obligations.scope_floor[0] | もとからあるテストがすべて通る | 16件中16件成功 | `npm test` の出力（このファイル） | build-and-test | Met |
