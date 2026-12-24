# Code Generation の計画 — 光り方の強化

## Summary

- Builds: 点数の数え上げ、ハートと星、夜空と花火、虹色の枠、中央端末で新しい写真を1枚ずつ大きく出す表示
- Touches: `public/js/effects.js`・`public/js/board-feed.js`（新しい）、`public/js/team.js`・`public/js/board.js`、`public/css/glow.css`・`public/css/app.css`、`config/glow.json`、`scripts/build-mock.js`、`README.md`、`test/`
- Tests: 単体テストを約 12 件足す（演出の決まり、中央端末の順番、お試しページの部品）。見た目と動きはブラウザで開いて確かめる

## 出典と前提

- 要件：`inception/requirements-analysis/requirements.md`（FR1〜FR3、NFR1〜NFR4）
- Unit 分けはない。サーバー、API、保存する記録、AWS の構成は変えない。
- テストは Testing Contract のとおり **test-after**。
- 前からあるファイルのうち `README.md` は、「光らない」が「ほんのり」に変わるので、光り方の説明の部分だけを直す。

## 手順

- [x] **Step 1. 設定**（FR1.3、FR3）
  - `config/glow.json` の 0点の段階を「ほんのり」、うすいオレンジ `#ffc9a3` にする。ほかの段階は変えない。
- [x] **Step 2. テストの道具の確認**
  - 変更前の `npm test` が通ることを確かめる。
- [x] **Step 3. 演出の部品**（FR1、FR1.1、FR1.2、FR1.4、NFR1〜NFR4）
  - `public/js/effects.js`：段階ごとの飾りの種類・数・時間の決まり、点数の数え上げ、canvas に描くハートと星・花火。前の演出を必ず止めてから始める。どこかで失敗しても、点数だけは最後の数字を出す。「動きを減らす」設定では飾りと数え上げをしない。
- [x] **Step 4. 中央端末の順番の部品**（FR2、FR2.1、FR2.2、NFR1）
  - `public/js/board-feed.js`：最初の読み込みは一覧に並べるだけ。そのあとに届いた写真は、届いた順に1枚ずつ大きく出してから一覧に足す。待ちが多いほど1枚の時間を短くする。大きく出す処理が失敗しても一覧には足す。
- [x] **Step 5. 部品のテスト**（作ったあとに書いて動かす）
  - `test/effects.test.js`、`test/board-feed.test.js` を足し、`test/glow.test.js` に「ほんのり」の確かめを足す。
- [x] **Step 6. スマホの画面**（FR1〜FR1.4、NFR1、NFR3）
  - `public/js/team.js`：点数が出る場面で演出を呼ぶ。送信は待たせない。縦長の写真でも点数が一緒に見えるように、写真の高さに上限を付ける。
- [x] **Step 7. 中央端末の画面**（FR2〜FR2.2、NFR1、NFR2）
  - `public/js/board.js`：大きく出す表示を作り、Step 4 の部品につなぐ。一覧の光は動かさない。
- [x] **Step 8. 見た目**（FR1.2、FR1.3、NFR2、NFR3）
  - `public/css/glow.css`、`public/css/app.css`：弱い光、虹色の枠、夜空、大きな表示。飾りの層はボタンの操作をさえぎらない。
- [x] **Step 9. お試しページ**（制約）
  - `scripts/build-mock.js` に新しい2つのファイルを足し、置きかえの文字列を合わせる。`test/build-mock.test.js` で、画面の JS が読む部品がすべて入ることを確かめる。
- [x] **Step 10. ブラウザでの確かめ**（FR1〜FR3、NFR1〜NFR4）
  - 本物のサーバーを手元で動かし、4つの段階、同じ段階が続くとき、95点のあとの30点、4枚同時、開き直し、100枚の一覧、「動きを減らす」設定、演出がエラーになるとき、を確かめる。画面の写真と動画を残す。
- [x] **Step 11. README と追跡表**
  - `README.md` の光り方の説明を直す。`code-summary.md` と `traceability.json` を書く。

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
