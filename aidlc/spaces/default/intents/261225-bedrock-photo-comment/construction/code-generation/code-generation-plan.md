# Code Generation の計画 — 写真のひとこと（Bedrock）

## Summary

- Builds: 写真を Claude Haiku 5.5 に見せ、実況ふうのひとことと「おだい クリア！」をスマホ・中央端末・履歴に出す
- Touches: `server/commenter.js`・`public/js/comments.js`（新しい）、`server/app.js`・`store.js`・`aws-store.js`・`lambda.js`、`public/js/team.js`・`board.js`・`history.js`、`public/team.html`、`public/css/app.css`、`infra/config.js`・`infra/lib/`、`mock/mock-api.js`、`scripts/build-mock.js`、`package.json`、`README.md`・`infra/README.md`、`test/`・`infra/test/`
- Tests: 単体テストを約 15 件、構成のテストを約 2 件足す。見た目と失敗したときの動きはブラウザで開いて確かめる

## 出典と前提

- 要件：`inception/requirements-analysis/requirements.md`（FR1〜FR2.2、NFR1〜NFR6）
- Unit 分けはない。テストは Testing Contract のとおり **test-after**。
- 流れ：スマホは今までどおり写真を送る → 送り終えたら、別の通信（`POST /photos/:id/comment`）でひとことを頼む → Lambda が Bedrock を呼び、記録に足して返す → スマホは発表のあとに出す。中央端末は、ひとことがまだの写真をしばらく問い合わせ直す。
- Bedrock は、今ある AWS の部品とそろう `@aws-sdk/client-bedrock-runtime` の Converse で呼ぶ。モデルごとに書き方が変わらないので、設定を変えるだけで Nova に替えられる（NFR6）。
- `README.md` と `infra/README.md` は、ひとことの説明、止め方、最初の1回の利用登録を短く足すだけにする。

## 保存する記録に足す項目

- `comment`（文字列、60文字以内、なくてもよい）：ひとこと。手元の `photos.json` と DynamoDB の写真の記録に足す。（FR1.2）
- `topicClear`（真のときだけ）：お題ができていたか。同じ記録に足す。（FR1.2、FR2）
- `commentRequestedAt`（日時）：AI に頼んだ印。1枚につき1回しか呼ばないために使い、画面には返さない。（FR1.3）

## 手順

- [x] **Step 1. 部品と設定**（NFR6）
  - `package.json`、`package-lock.json` に `@aws-sdk/client-bedrock-runtime` を足す。`infra/config.js` に、モデルの名前 `commentModelId` を足す（空にすると止まる）。
- [x] **Step 2. テストの道具の確認**
  - 変更前の `npm test` が通ることを確かめる。
- [x] **Step 3. 記録と置き場**（FR1.2、FR1.3）
  - `server/store.js`、`server/aws-store.js`：`claimComment(id)`（まだ頼んでいなければ印を付けて真を返す）と `setComment(id, { comment, topicClear })` を足す。
- [x] **Step 4. 置き場のテスト**（作ったあとに書いて動かす）
  - 同時に頼んでも1つだけが真になること、ひとことが一覧と取得に出ること、前の記録が今までどおりなことを足す。
- [x] **Step 5. AI を呼ぶ部品**（FR1、FR1.4、FR2、FR2.1、NFR2、NFR4、NFR5）
  - `server/commenter.js`：AI への指示、Converse の呼び出し、最大11秒の打ち切り、返事の確かめ（60文字以内、形、拒否）。
- [x] **Step 6. AI を呼ぶ部品のテスト**
  - よい返事、長すぎる文、壊れた返事、拒否、時間切れ、お題がないとき、お題を命令ではなくデータとして渡すことを確かめる。
- [x] **Step 7. サーバーの受付と Lambda**（FR1.3、NFR1、NFR4〜NFR6）
  - `server/app.js`：`POST /photos/:id/comment` と、`/config` の `comments`。撮ってから10分をすぎた写真では AI を呼ばない。失敗しても、ひとことなしの記録を返す。ログには番号、時間、トークン数、エラーの名前だけを書く。
  - `server/lambda.js`：環境変数 `COMMENT_MODEL_ID` があるときだけ、AI を呼ぶ部品を作る。
- [x] **Step 8. サーバーと Lambda のテスト**
  - 1回だけ呼ぶこと、鍵がないと断ること、失敗しても 200 で返ること、設定が空なら呼ばないこと、ログに文が出ないことを足す。
- [x] **Step 9. AWS の構成**（NFR4〜NFR6）
  - `infra/lib/app-stack.js`：環境変数と、そのモデルだけを呼べる権限（`jp.` の推論プロファイルと、東京・大阪のモデル）。`infra/lib/data-stack.js` の項目の説明を直す。`infra/test/stacks.test.js` を直して足す。
- [x] **Step 10. 画面**（FR1.1、FR1.2、FR2〜FR2.2、NFR1、NFR2、NFR5）
  - `public/js/comments.js`：ひとことの部品と、ひとことを待っている写真の数え方。
  - `public/team.html`、`public/js/team.js`：発表のあとに出す。次を撮ったら前のひとことは出さない。
  - `public/js/history.js`：ひとことを出し、あとから足せるようにする。
  - `public/js/board.js`：大きな表示と一覧に出す。待っている写真を最大60秒だけ問い合わせ直す。
  - `public/css/app.css`：見た目。
- [x] **Step 11. 画面の部品のテスト**
  - `test/comments.test.js` を足し、`test/history.test.js` に足す。
- [x] **Step 12. お試しページ**（制約）
  - `mock/mock-api.js`、`scripts/build-mock.js`：見本のひとことを出す。`test/build-mock.test.js` で確かめる。
- [x] **Step 13. ブラウザでの確かめ**（FR1〜FR2.2、NFR1、NFR2、NFR5）
  - AI を差し替えた手元のサーバーで、成功、遅い、失敗、機能を止めたとき、発表の途中の次の撮影、4枚同時を確かめ、画面の写真を残す。
- [x] **Step 14. README と追跡表**
  - `README.md`、`infra/README.md` を直し、`code-summary.md` と `traceability.json` を書く。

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
