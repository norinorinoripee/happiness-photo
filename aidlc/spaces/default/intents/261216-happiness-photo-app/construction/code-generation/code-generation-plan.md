# コード生成の計画（Code Generation Plan）— 正月親戚会 幸せ度フォト（最初の版）

## Summary

- Builds: スマホのブラウザで撮った写真の幸せ度を AI が出し、点数に応じて光らせ、中央端末の一覧に集めて保存する Web アプリ（Node.js のサーバー1つと、撮影ページ・中央端末ページ・QR ページ）
- Touches: リポジトリ直下に新しく `package.json`、`server/`、`public/`、`config/`、`test/`、`README.md` を作る。既存のファイルは変えない
- Tests: Node.js 標準のテストランナー（`node --test`）で、要件ごとの単体テストを約12件（点数の計算、光り方の段階、保存、API の受け付けと拒否）

## 作り方の方針

- 言語と仕組み：Node.js 22（ES モジュール）と Express。画面はフレームワークを使わない素の HTML・CSS・JavaScript。（FR1：インストール不要のブラウザだけで動かすため）
- 表情の判定：`@vladmandic/face-api` を npm から入れ、その本体とモデルファイルを自分のサーバーから配る。判定は撮影したスマホのブラウザの中で行う。当日に外部の CDN が使えなくても動くようにするため。（FR2、NFR1、NFR2）
- 撮影：`<input type="file" accept="image/*" capture="environment">` でスマホのカメラを開く。多くのスマホのブラウザで確実に動くため。（FR1、仮定 A2）
- 中央端末：数秒ごとにサーバーへ新しい写真を問い合わせて一覧に足す。操作はいらない。（FR4）
- 保存：写真は `data/photos/` に JPEG で、点数などは `data/photos.json` に書く。サーバーを止めて起動し直しても残る。（FR5）
- 見られる人を限る：すべてのページと API の URL に、推測されにくいイベントの鍵（`EVENT_KEY`、環境変数）を入れる。鍵が違えば 404 を返す。（NFR4、仮定 A4）
- 光り方の設定：`config/glow.json` に段階と点数を書く。サーバーは問い合わせのたびに読み直すので、ページを再読み込みすれば新しい設定になる。（FR3.1）
- テストの進め方：先に層を作り、その層のテストを書いて動かす（test-after）。

## 手順（Steps）

- [x] **Step 1 — プロジェクトの土台と本番の設定**（FR1）
  - `package.json`（`"type": "module"`、依存：`express`、`@vladmandic/face-api`、`qrcode`。スクリプト：`start`、`test`）を作る。
  - `config/teams.json`（4チームの番号と名前「チーム1」〜「チーム4」）と `config/glow.json`（光り方の段階）を作る。
  - `.env.example` に `EVENT_KEY`、`PORT`、`DATA_DIR` を書く。鍵の実際の値はコードやリポジトリに書かない。
  - `.gitignore` は変えない。保存データの置き場 `data/` は、`data/.gitignore`（中身は `*` と `!.gitignore`）でリポジトリに入らないようにする。
- [x] **Step 2 — テストランナーの準備**（FR2）
  - `package.json` の `test` スクリプトを `node --test test/` にする。単体テストを動かすコマンドは、リポジトリ直下で `npm test`。追加の依存は入れない。
- [x] **Step 3 — 写真の記録と保存を作る**（FR5、FR4）
  - `server/store.js`：写真の記録の保存と一覧。記録は `id`、`team`、`score`、`file`、`createdAt`。`data/photos.json` へは一時ファイルに書いてから置き換えるので、途中で止まっても壊れにくい。書き込みは1件ずつ順番に行う。`after` を付けると、それより新しい記録だけを返す。
- [x] **Step 4 — 保存のテストを書いて動かす**（FR5、FR4）
  - `test/store.test.js`：ストアを作り直しても写真と点数が残る／`after` より新しい記録だけが返る。
- [x] **Step 5 — 点数の計算と光り方の段階を作る**（FR2、FR2.1、FR2.2、FR3、FR3.1、FR4.1）
  - `public/js/scoring.js`：顔ごとの表情の結果（`happy` の確からしさ 0〜1）の一覧から、幸せ度 0〜100 の整数を出す。いちばん高い人の点数を使う。顔が0人なら `null` を返す。ブラウザとテストの両方で使う。
  - `public/js/glow.js`：点数と段階の一覧（`min`、`label`、`color`、`level`）から、当てはまる段階を選ぶ。スマホと中央端末で同じ関数を使うので、同じ段階で光る。最初の段階は「0〜39 光らない／40〜69 ふんわり／70〜89 きらきら／90〜100 まぶしい」とし、試してから変える。
- [x] **Step 6 — 点数と光り方のテストを書いて動かす**（FR2、FR2.1、FR2.2、FR3、FR3.1、FR4.1）
  - `test/scoring.test.js`：笑顔のほうが高い点数／顔0人は `null`／何人もいれば最高点／0〜100 の整数に収まる。
  - `test/glow.test.js`：点数に合う段階が選ばれる（境目を含む）／段階の一覧を変えると選ばれる段階が変わる。
- [ ] **Step 7 — サーバーと API を作る**（FR1、FR1.1、FR3.1、FR4、NFR1、NFR4）
  - `server/app.js`：Express のアプリを作る関数（テストから鍵、保存先、設定の場所を渡せる）。
    - `GET /e/:key/team/:team` 撮影ページ、`GET /e/:key/board` 中央端末ページ、`GET /e/:key/qr` 4チーム分の QR ページ。
    - `GET /api/e/:key/config` 光り方の設定とチームの一覧（問い合わせのたびにファイルを読み直す）。
    - `POST /api/e/:key/photos` 写真（JPEG の data URL）、チーム、点数を受け取って保存する。チームは `config/teams.json` にある番号、点数は 0〜100 の整数、画像は JPEG で 5MB まで。合わなければ 400 を返し、理由を返す。
    - `GET /api/e/:key/photos?after=<id>` 新しい写真の一覧。`GET /api/e/:key/photos/:id.jpg` 写真の画像。
    - `GET /api/e/:key/qr` 4チームの撮影ページの URL と、その QR コード（画像の data URL）。
    - 鍵が違えば 404。予期しないエラーはログに書き、500 と短い説明を返す。サーバー全体は止めない。
  - `server/index.js`：起動。`EVENT_KEY` がない、または16文字より短いときは理由を出して起動しない。起動時に4チームと中央端末の URL を表示する。
- [ ] **Step 8 — API のテストを書いて動かす**（FR1.1、FR2、FR3.1、FR4、NFR4）
  - `test/app.test.js`：正しい鍵とチームで送ると保存され一覧に出る／鍵が違えば 404／チーム・点数・画像が合わなければ 400 で何も保存されない／設定の API がファイルを読み直す。テストは一時フォルダに保存し、本番の `data/` は使わない。
- [ ] **Step 9 — 画面を作る**（FR1、FR1.1、FR2、FR2.1、FR3、FR4、FR4.1、NFR1、NFR2）
  - 撮影ページ `public/team.html`、`public/js/team.js`：URL からチームを決めて表示する（チームを選ぶ操作はない）。撮影 → 長い辺 1280px に縮める → 顔を判定 → 顔がなければ「顔が見つからなかったよ。もう一回撮ってね」と出し、すぐ撮り直せる → 点数と光り方を表示 → サーバーへ送る。送るのに失敗したら、写真を残したまま「もう一度送る」ボタンを出す。モデルの読み込みに失敗したら、再読み込みを促す。どの失敗でも次の撮影はできる状態に戻す。
  - 中央端末ページ `public/board.html`、`public/js/board.js`：3秒ごとに新しい写真を問い合わせ、一覧の先頭に足す。写真ごとにチーム名と点数を出し、同じ段階で光らせる。通信に失敗しても次の問い合わせを続ける。
  - QR ページ `public/qr.html`、`public/js/qr.js`：4チームの QR コードを並べる。
  - 共通の見た目 `public/css/app.css` と光る演出 `public/css/glow.css`（`level` ごとの影とアニメーション）。
  - 操作できる要素と確かめる要素に `data-testid` を付ける（`capture-button`、`retry-send-button`、`result-score`、`result-photo`、`message`、`board-list`、`board-item`、`qr-item`）。
- [ ] **Step 10 — 画面の動きの確かめ方を決める**（FR1、FR2、FR3、FR4、FR4.1）
  - 画面の動き（カメラ、表情の判定モデル、光る演出）はブラウザの中でしか動かないため、単体テストは書かない。画面が使う点数の計算と光り方の段階は Step 6 で確かめている。実際のスマホと中央端末での確かめ方は README と `unit-test-instructions.md` に書き、Build and Test で行う。
- [ ] **Step 11 — 起動の設定**（NFR2）
  - `npm start` で `server/index.js` を起動する。`PORT` の初期値は 3000、`DATA_DIR` の初期値は `data/`。
- [ ] **Step 12 — 使い方の説明と追跡表**（NFR1、NFR2）
  - `README.md`：起動のしかた、`EVENT_KEY` の決め方、QR ページの使い方、光り方の変え方、本番前の30分テストのやり方、当日サーバーを置く場所の候補。

## Assumptions

- 記録の `id`（写真ごとの番号）、`file`（画像ファイルの名前）、`createdAt`（撮った時刻）は、FR4（新しい写真を一覧に足す）と FR5（写真と点数を残す）に必要な要素として、写真の記録に含める。
- 点数はスマホのブラウザで出し、サーバーはその点数を受け取って保存する。家族だけが鍵付きの URL で使うため、点数のごまかしは考えない（仮定 A4、`poc`）。
- サーバーを動かす場所（スマホのモバイル回線から届く公開の場所）は、このステージでは決めない。Build and Test で手元の PC から動かして確かめ、当日の置き場所は README に候補を書く。
- チームの名前は「チーム1」〜「チーム4」とし、`config/teams.json` で変えられるようにする（FR1.1 の4チームを表すため）。

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "org",
  "ordering": "implement each applicable testable layer, then write and run that layer's tests.",
  "scope": "poc",
  "test_strategy": "minimal",
  "project_type": "greenfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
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
    "runner_step": "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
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
      "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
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
  "input_sha256": "sha256:97bdefa0b0dfb6681c9f98e73e805644f4626c8f85c567117b7e777775aad8b5",
  "contract_sha256": "sha256:5b658c44eb383d5747fa81753fb83939c48af9b94d9994160fbfa50ef3dd5240"
}
```
