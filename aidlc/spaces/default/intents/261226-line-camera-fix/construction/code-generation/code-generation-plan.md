# Code Generation の計画 — アプリの中で開いたときのカメラと、ページが落ちる件

## Summary

- Builds: 配る URL に普通のブラウザで開く印を付け、アプリの中では案内を出す。AI のメモリをすぐ返し、落ちた端末では動きを軽くする
- Touches: `server/app.js`、`public/js/team.js`、`public/js/device.js`（新しい）、`public/team.html`、`public/css/app.css`、`scripts/build-mock.js`、`README.md`、テスト3つ
- Tests: 単体テストを4件足し、URL の形を見ているテストを直す。画面とメモリは、ブラウザで開いて確かめる

## 出典と前提

- 要件：`inception/requirements-analysis/requirements.md`（FR1〜FR3.1、NFR1、NFR2）
- Unit 分けはない。テストは Testing Contract のとおり **test-after**。
- AWS の構成は変えない。同じ内容の試作をリポジトリの外の写しで動かし、本人に案内の画面を見せてある。

## 手順

- [x] **Step 1. テストの道具の確認**
  - 今ある `npm test` が動くことを確かめる。
- [x] **Step 2. 配る URL**（FR1、FR1.1）
  - `server/app.js`：QR ページ、撮影ページ、中央端末の URL の終わりに `?openExternalBrowser=1` を付ける。
  - `test/app.test.js`、`test/lambda.test.js`：URL の形を直し、印が付いた URL でページが開くテストを足す。
- [x] **Step 3. 端末の見分けと、落ちたことの記録**（FR2、FR3.1）
  - `public/js/device.js`：Android のアプリの中のブラウザの見分けと、撮影の途中で落ちたかを `sessionStorage` に残す部品。DOM に触らない。
  - `test/device.test.js`：見分け、落ちたときと終わったとき、保存できないとき。
- [x] **Step 4. 撮影ページ**（FR2、FR2.1、FR3、FR3.1、NFR1）
  - `public/team.html`、`public/css/app.css`：案内の場所と見た目。
  - `public/js/team.js`：案内を出す。AI のメモリをすぐ返す設定。元の写真と絵のメモリを返す。落ちたあとは飾りと光の動きをやめる。
  - `scripts/build-mock.js`：お試しページにも `device.js` を運ぶ。
- [x] **Step 5. ブラウザでの確かめ**（FR1.1〜FR3.1、NFR2）
  - LINE・Chrome・iPhone の名乗りでの表示、幅 320 と 390、撮影、閉じる・また開く、落ちたあとの動き、メモリの量。
- [x] **Step 6. README と追跡表**
  - `README.md` に、LINE で送るときと、軽くなるときの説明を足す。`code-summary.md` と `traceability.json` を書く。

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
