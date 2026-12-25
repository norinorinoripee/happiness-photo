# Code Generation の計画 — 履歴、お題、点数発表の演出

## Summary

- Builds: 撮る前のお題、ひとけたずつの点数発表、自分のチームの写真の履歴
- Touches: `public/js/topics.js`・`public/js/history.js`・`config/topics.json`（新しい）、`public/js/effects.js`・`team.js`・`board.js`・`board-feed.js`、`public/team.html`、`public/css/`、`server/app.js`・`store.js`・`aws-store.js`、`mock/mock-api.js`、`scripts/build-mock.js`、`README.md`、`test/`
- Tests: 単体テストを約 15 件足し、発表の長さに関わる今のテストを新しい要件に合わせる。見た目と動きはブラウザで開いて確かめる

## 出典と前提

- 要件：`inception/requirements-analysis/requirements.md`（FR1〜FR3.3、NFR1〜NFR6）
- Unit 分けはない。AWS の構成と権限は変えない。
- テストは Testing Contract のとおり **test-after**。
- 前からあるファイルのうち `README.md` は、発表の演出の説明が古くなる部分を直し、お題の変え方を短く足すだけにする。

## 保存する記録に足す項目

- `topic`（文字列、40文字以内、なくてもよい）：撮ったときのお題。手元の `photos.json` と DynamoDB の写真の記録に足す。（FR1.3、NFR5）

## 手順

- [x] **Step 1. 設定**（FR1.2）
  - `config/topics.json` に、要件の20個のお題を入れる。
- [x] **Step 2. テストの道具の確認**
  - 変更前の `npm test` が通ることを確かめる。
- [x] **Step 3. 記録と置き場**（FR1.3）
  - `server/store.js`、`server/aws-store.js`：`topic` があれば記録に足し、一覧と取得で返す。なければ項目を作らない。
- [x] **Step 4. 置き場のテスト**（作ったあとに書いて動かす）
  - `test/store.test.js`、`test/aws-store.test.js` に、お題が残ることと、お題のない記録が今までどおりなことを足す。
- [x] **Step 5. サーバーの受付**（FR1.2、FR1.3、NFR1、NFR5）
  - `server/app.js`：`/config` に `topics` を足す。`topics.json` が壊れていたら、ログに書いて空の一覧を返す。写真の受付で `topic` を確かめる。
- [x] **Step 6. サーバーのテスト**
  - `test/app.test.js` に、お題の保存、断る入力、壊れた `topics.json` を足す。
- [x] **Step 7. 計算と順番の部品**（FR1、FR1.1、FR2〜FR2.3、FR3〜FR3.2、NFR1〜NFR3）
  - `public/js/topics.js`：お題を重ならない順に出す。
  - `public/js/effects.js`：数え上げを「ひとけたずつ」に替え、止まった瞬間に星がはじける飾りを足す。`reveal` は発表が終わると解決する Promise を返す。
  - `public/js/history.js`：自分のチームだけを新しい順に並べ、6枚ずつ出し、画像を1枚ずつ読む。
  - `public/js/board-feed.js`：1枚を大きく出す時間を、発表の長さに合わせて延ばす。
- [x] **Step 8. 部品のテスト**
  - `test/topics.test.js`、`test/history.test.js` を足し、`test/effects.test.js`、`test/board-feed.test.js` を新しい要件（FR2、FR2.2）に合わせる。
- [x] **Step 9. 画面**（FR1〜FR3.3、NFR1〜NFR3、NFR5）
  - `public/team.html`、`public/js/team.js`：お題の札と「べつの おだい」、発表、履歴をつなぐ。どれが失敗しても撮影と送信は続ける。
  - `public/js/board.js`：大きな表示と一覧にお題を出す。発表を「ひとけたずつ」にする。
  - `public/css/app.css`、`public/css/glow.css`：お題の札、数字の箱、履歴の見た目。
- [x] **Step 10. お試しページ**（制約）
  - `scripts/build-mock.js`、`mock/mock-api.js`：新しい部品とお題を足し、履歴の写真をブラウザの中の記録から出す。`test/build-mock.test.js` で確かめる。
- [x] **Step 11. ブラウザでの確かめ**（FR1〜FR3.3、NFR1〜NFR6）
  - 手元の本物のサーバーで、0・7・82・95・100点、発表の途中の次の撮影、4枚同時、履歴の20枚、「動きを減らす」設定、わざと失敗させたときを確かめ、画面の写真と動画を残す。
- [x] **Step 12. README と追跡表**
  - `README.md` を直し、`code-summary.md` と `traceability.json` を書く。

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "team",
  "ordering": "試せる層ごとに、先に作ってから、その層のテストを書いて動かす。",
  "scope": "express",
  "test_strategy": "minimal",
  "project_type": "brownfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    },
    {
      "layer": "team",
      "text": "- **Methodology**: test-after\n- **Methodology evidence**: 1周目は、層を作ってからその層のテストを書いて動かしました。今回もこの進め方を続けます（Q5）。\n- **Ordering**: 試せる層ごとに、先に作ってから、その層のテストを書いて動かす。\n- テストは Node.js 標準のテストランナー（`node --test`、`npm test`）で書きます。\n- pull request でも CI で `npm test` を動かし、通ってからマージします（Q5）。\n- 行カバレッジは 80% 以上にします。対象は `server/` と AWS 用の入口のコードです。画面の JS（カメラ、表情の判定、光る演出）はこの対象に入れず、スモークテストで確かめます（Q5）。\n- テスト方針（Test Strategy）は Standard です。"
    }
  ],
  "obligations": {
    "strategy": "minimal",
    "strategy_volume": [
      "One verifiable test per requirement at the narrowest effective level.",
      "At least one happy-path unit test per component.",
      "Unit tests are the default; a bugfix/security scope floor may require an integration or E2E regression when that is the narrowest level that reproduces the defect."
    ],
    "scope_floor": [
      "Keep the existing test suite green.",
      "This scope adds no extra new-test floor beyond the selected test strategy."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "test-after",
    "runner_step": "Verify the existing test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Verify the existing test runner/configuration and record the exact unit-scoped command.",
      "Data model / database behavior - implement.",
      "Data model / database behavior - write and run its tests after implementation.",
      "Repository / data access - implement.",
      "Repository / data access - write and run its tests after implementation.",
      "Business logic - implement.",
      "Business logic - write and run its tests after implementation.",
      "API / endpoint - implement.",
      "API / endpoint - write and run its tests after implementation.",
      "Frontend behavior - implement.",
      "Frontend behavior - write and run its tests after implementation.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:616db83593be16991219dac87cb32d4f4401029ebe592b2993d6862f31a8a535",
  "contract_sha256": "sha256:dd3b0c7c8d442d29cdf1bacce0cee7ab85c704321b6db8bb2d16aede668cdc2f"
}
```
