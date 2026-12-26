# Code Generation の計画 — 遊び方の説明ページ

## Summary

- Builds: 鍵なしで開ける遊び方の説明ページ `/asobikata` を作り、チームの QR のページからつなぐ
- Touches: `public/howto.html`（新しい）、`server/app.js`、`public/qr.html`、`scripts/build-mock.js`、`mock/index.html`、`README.md`、`test/howto.test.js`（新しい）
- Tests: 単体テストを4件足す。見た目とリンクは、ブラウザで開いて確かめる

## 出典と前提

- 要件：`inception/requirements-analysis/requirements.md`（FR1〜FR5、NFR1〜NFR3）
- Unit 分けはない。テストは Testing Contract のとおり **test-after**。
- AWS の構成は変えない。CloudFront は `/static/*` と `/vendor/*` のほかを全部 Lambda に渡し、`build-lambda.js` は `public/` のすぐ下の HTML を全部運ぶので、直さなくてよい。
- 同じ内容の試作をリポジトリの外の写しで動かし、本人に画面を見せてある。

## 手順

- [x] **Step 1. テストの道具の確認**
  - 今ある `npm test` が動くことを確かめる。
- [x] **Step 2. サーバーの道**（FR1）
  - `server/app.js`：鍵を確かめない `/asobikata` を足し、`howto.html` を返す。
- [x] **Step 3. 説明ページ**（FR2、FR3、NFR1、NFR2）
  - `public/howto.html`：5つの手順、4つの段階、3つのこつ。絵は SVG、見た目は同じファイルの CSS だけで作る。JS、外の部品、鍵、写真、名前を入れない。
- [x] **Step 4. つなぐ所**（FR4、FR5）
  - `public/qr.html`：「あそびかたを みる」を足し、新しいタブで開く。
  - `scripts/build-mock.js` と `mock/index.html`：お試しページにも説明ページを入れる。
- [x] **Step 5. テスト**（作ったあとに書いて動かす）
  - `test/howto.test.js`：鍵なしで開けて鍵が入っていないこと、段階が `glow.json` と同じこと、ボタンの名前が撮影ページと同じこと、JS と外の URL がないこと。
- [x] **Step 6. ブラウザでの確かめ**（FR3、FR4、NFR2）
  - 幅 320、390、1080、1280 で、はみ出しと漢字がないこと。QR のページから開けること。
- [x] **Step 7. README と追跡表**
  - `README.md` の画面の表に1行足す。`code-summary.md` と `traceability.json` を書く。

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
