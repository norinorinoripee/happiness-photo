# ビルドとテストのまとめ（Build and Test Summary）

## 全体の状態

- ビルド：成功。`npm ci` でエラーなく部品が入る。ビルド（変換やまとめる作業）は不要で、`npm start` でそのまま動く。
- 必要なもの：Node.js 22 以上、環境変数 `EVENT_KEY`。詳しくは `build-instructions.md`。

## 作ったテストの種類

| 種類 | 置き場所 | 実行した場所 | 結果 |
|---|---|---|---|
| 単体テスト | `test/*.test.js`（16件） | Node.js | 16件成功 |
| 実際のブラウザでのスモークテスト | `browser-smoke.cjs`（11件） | Chromium（Playwright、スマホの画面の大きさ） | 11件成功 |
| 本番前の30分テスト | README の手順 | まだ（スマホの実機とモバイル回線が必要） | 1月2日の前に人が行う |

テスト方針は Minimal なので、統合テスト・性能テスト・セキュリティテストの手順書は作っていない。

## カバレッジの見込み

- `poc` と Minimal のため、行カバレッジの下限はない。測っていない。
- 要件ごとに1つ以上の確かめがあり、部品ごとにうまくいく場合の単体テストがある（Target Verification Matrix を参照）。

## Target Verification Matrix

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| TC-STRATEGY-1 | `code-generation-plan.md` › Testing Contract › obligations.strategy_volume[0] | 要件ごとに確かめるテストが1つ以上ある | FR1.1〜FR5 と NFR4 に単体テストがある。FR1 は Chromium のスモークテストで確かめた。NFR1・NFR2 は実機の30分テスト。NFR3 は作るものがない | `test-results.md`（`npm test` と `browser-smoke.cjs` の出力） | build-and-test | Met |
| TC-STRATEGY-2 | `code-generation-plan.md` › Testing Contract › obligations.strategy_volume[1] | 部品ごとにうまくいく場合の単体テストが1つ以上ある | 保存、点数、光り方、サーバー API にある。画面は Chromium のスモークテストで確かめた | `test-results.md` | build-and-test | Met |
| TC-SCOPE-1 | `code-generation-plan.md` › Testing Contract › obligations.scope_floor[0] | もとからあるテストがすべて通る | 16件中16件成功 | `test-results.md` | build-and-test | Met |

NFR の要件ファイル（`nfr-requirements/`、`nfr-design/`）は、`poc` では作っていない。CI で動かす決まりは Testing Contract にない。

## 準備の状態

- **ビルドの準備**：できている。
- **テストの準備**：できている。単体テストとスモークテストがすべて通った。
- **当日に使う準備**：まだ。次の2つが残っている。
  1. スマホのモバイル回線から HTTPS で届く場所に、サーバーを置く。
  2. 4台のスマホと中央端末で30分テストをする。

## 分かっている限界と残っていること

- スマホの実機とモバイル回線では、まだ動かしていない（NFR1、NFR2）。スモークテストは Chromium で、スマホの画面の大きさにして動かしたもので、実機ではない。
- 表情の判定は、AI の見方で点数が決まる。見本の写真では、笑顔の顔が 97〜100 点、無表情や悲しい顔は低い点になった。家族の写真でどんな点数になるかは、30分テストで見て、光り方の点数（`config/glow.json`）を合わせる。
- コード生成のレビューでリスクとして受け入れた指摘（R-01 実機での判定、R-02 受け付けられない写真の再送、R-03 一覧が増えたときの重さ）は、30分テストで確かめる。
- リポジトリの `.gitignore` に `node_modules/` が入っていない。この作業環境では除外しているが、ほかの PC で `npm ci` すると `git status` に出る。
