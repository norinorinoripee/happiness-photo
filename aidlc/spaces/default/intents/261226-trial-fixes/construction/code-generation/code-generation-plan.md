# Code Generation の計画 — 試しで見つかった7つの修正

## Summary

- Builds: 送れなかった知らせが隠れる、送れなかった写真が消える、という2つの問題と、小さな5つの見た目や言葉を直す
- Touches: `public/js/outbox.js`（新しい）、`public/js/team.js`・`effects.js`、`public/team.html`、`public/css/app.css`、`scripts/build-mock.js`、`README.md`、`test/`
- Tests: 単体テストを3件足し、1件を直す。見た目と通信の失敗は、ブラウザで開いて確かめる

## 出典と前提

- 要件：`inception/requirements-analysis/requirements.md`（FR1〜FR6、NFR1、NFR2）
- Unit 分けはない。テストは Testing Contract のとおり **test-after**。
- サーバー、AWS の構成、設定は変えない。
- 同じ内容の試作を、リポジトリの外の写しで動かし、本人に画面を見せてある。この計画を書いた時点で、試作の差分はもう作業フォルダに入っている。

## 手順

- [x] **Step 1. テストの道具の確認**
  - 今ある `npm test` が動くことを確かめる。
- [x] **Step 2. まだ送れていない写真の列**（FR2）
  - `public/js/outbox.js`：新しい写真から順に送り、送れなかったものだけを残す。通信そのものができないときは、残りを試さない。サーバーに断られた写真があっても、ほかは送る。DOM に触らない。
- [x] **Step 3. 列のテスト**（作ったあとに書いて動かす）
  - `test/outbox.test.js`：次の写真を足しても残ること、1枚だけ断られたとき、通信ができないとき。
- [x] **Step 4. 撮影ページ**（FR1、FR1.1、FR2、FR3、FR4、NFR2）
  - `public/team.html`：知らせを、画面の下に残るボタンのまとまりの中へ移す。ボタンの文をひらがなにする。
  - `public/js/team.js`：1枚だけの `pending` を列に替える。残った枚数を知らせる。ひとことが出たら、送れた知らせを消す。処理に失敗したら前の結果を消す。文をひらがなにする。
  - `public/css/app.css`：結果が出ている間の知らせを低くする。送れなかったときは、おだいの札の代わりに知らせを見せる。
- [x] **Step 5. 演出の言葉と中央端末**（FR5、FR6）
  - `public/js/effects.js` の「□」を「？」にし、`test/effects.test.js` を合わせる。
  - `public/css/app.css`：チーム名とおだいに、ひとことと同じ暗い下地を敷く。
- [x] **Step 6. お試しページ**（NFR1）
  - `scripts/build-mock.js` に新しい部品を足す。今ある `test/build-mock.test.js` で確かめる。
- [x] **Step 7. ブラウザでの確かめ**（FR1〜FR6、NFR1、NFR2）
  - 小さなスマホ（375×553）、iPhone 13、中央端末の横長と縦長。通信の切断、1枚だけの失敗、読めない写真、顔なし、古い画面との組み合わせ。
- [x] **Step 8. README と追跡表**
  - `README.md` の30分テストの文を、新しい言葉と動きに合わせる。`code-summary.md` と `traceability.json` を書く。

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
