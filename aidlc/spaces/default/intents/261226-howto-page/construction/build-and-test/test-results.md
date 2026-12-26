# テストの結果 — 遊び方の説明ページ

実行した日：2026-12-26（UTC）。対象はコミット b020034 のコード。失敗はない。

## ビルド

| コマンド | 結果 |
|---|---|
| `node scripts/build-mock.js` | 成功（終了コード 0）。`howto.html` が入った |
| `node scripts/build-lambda.js` | 成功（終了コード 0）。`howto.html` が入った |
| `npx cdk synth -q`（仮のアカウント番号） | 成功（終了コード 0） |

## テスト（Node.js）

| コマンド | 合計 | 成功 | 失敗 |
|---|---|---|---|
| `unit-test-instructions.md` のコマンド（3ファイル） | 26 | 26 | 0 |
| `node --test infra/test/stacks.test.js` | 15 | 15 | 0 |
| `npm run test:coverage`（全部） | 102 | 102 | 0 |

- `server/` の行カバレッジ：96.97%（下限 80%）
- `npm audit --omit=dev --audit-level=high`：0件
- pull request #12 の CI「テスト」も成功

## ブラウザの確かめ（Chromium、Playwright から操作）

| ID | 確かめたこと | 結果 |
|---|---|---|
| B1 | 幅 320、390、1080、1280 で `/asobikata` を開く | 200。横のはみ出し、切れた文字、漢字はどれも 0。読み込むのは HTML 1つだけ |
| B2 | QR のページの「あそびかたを みる」 | 新しいタブで `/asobikata` が開いた |
| B3 | お試しページの入口と QR のページのリンク | どちらも説明ページが開いた |

## 失敗と、残った目標

なし。本番の `/asobikata` は、配ったあとに本人のスマホで見る。
