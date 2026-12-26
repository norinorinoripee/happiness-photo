# Code Generation の計画 — セッションの管理

## Summary

- Builds: 管理の画面 `/kanri` と、セッションごとに分かれた写真・撮影ページ・中央端末・QR のページを作る
- Touches: `server/`（`sessions.js` は新しい）、`public/`（`kanri.html`、`js/kanri.js`、`js/kanri-key.js` は新しい）、`test/`、`README.md`、`infra/README.md`
- Tests: 単体テストを足し、今あるテストは URL の準備だけを差し替える。画面の動きはブラウザで開いて確かめる

## 出典と前提

- 要件：`inception/requirements-analysis/requirements.md`（FR1〜FR7、NFR1〜NFR4）
- 設計：`inception/requirements-analysis/design.md`（穴さがしの結果を含む）
- Unit 分けはない。テストは Testing Contract のとおり **test-after**。
- AWS の構成と権限は変えない。ライブラリも足さない。
- `README.md` と `infra/README.md` は、URL と鍵の説明が今の動きと合わなくなるので直す。

## 手順

- [x] **Step 1. テストの道具の確認**
  - 今ある `npm test` が動くことを確かめる。
- [x] **Step 2. セッションの決まり**（FR2、NFR1）
  - `server/sessions.js`：鍵の形、乱数、名前の確かめ、閉じているときのエラー。
- [x] **Step 3. 置き場**（FR2〜FR6、NFR2）
  - `server/aws-store.js` と `server/store.js`：セッションの一覧、作る、状態を変える、URL の作り直し。写真はセッションごとに分ける。セッション1は今のデータを使う。
  - 写真の記録は、セッションが開いているときだけ書く。
- [x] **Step 4. サーバーの道**（FR1、FR3.1、FR4、FR5、NFR1）
  - `server/app.js`：管理の API と `/kanri`、セッションの鍵の確認、409、ログの伏せ字。`server/index.js`：案内を `/kanri` にする。
- [x] **Step 5. サーバーのテスト**（作ったあとに書いて動かす）
  - `test/sessions.test.js`（新しい）、`test/aws-store.test.js`、`test/store.test.js`、`test/app.test.js`、`test/lambda.test.js`、`test/helpers/aws-mocks.js`。
- [x] **Step 6. 画面**（FR1.1、FR4.1、FR4.2、FR7、NFR4）
  - 管理の画面を作る。撮影ページ、中央端末、QR のページに、名前、終わった知らせ、URL が使えない知らせを足す。
- [x] **Step 7. 画面の部品のテスト**
  - `test/outbox.test.js`、`test/kanri-key.test.js`（新しい）。
- [x] **Step 8. ブラウザでの確かめ**（FR1〜FR7、NFR4）
  - 作る、撮る、閉じる、送れない、また開く、送り直す、作り直す、を通しで動かす。幅 320、390、1280 のはみ出しを見る。お試しページ（モック）も動くこと。
- [x] **Step 9. 説明と追跡表**
  - `README.md`、`infra/README.md` を直す。`code-summary.md` と `traceability.json` を書く。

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
