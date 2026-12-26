# Build and Test のまとめ — 写真のひとこと（Bedrock）

## 結果

- ビルド、テスト（アプリ95件、AWS の構成15件）、ブラウザの確かめ 12項目が、すべて通った。
- 本物の Bedrock を呼ばないと確かめられない目標が3つ残っている（`Unverified`）。
- テスト方針は Minimal なので、結合・性能・セキュリティのテストの手順書は作らない。

## Target Verification Matrix

B の番号は `test-results.md` の表。

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| COV-server | team.md Testing Posture | 行カバレッジ 80% 以上 | 96.97% | `npm run test:coverage`、終了コード 0 | build-and-test | Met |
| SUITE | Testing Contract | 全部のテストが通る | 95件と15件が成功、失敗 0 | `test-results.md` | build-and-test | Met |
| FR1 | requirements.md | 1枚に1つ、60文字以内 | そのとおり。61文字は捨てる | `test/commenter.test.js`（Node）、Chromium B1、B2 | build-and-test | Met |
| FR1.1 | requirements.md | 発表が終わるまで出ない | 出ない。遅れたときはできたところで出る | Chromium B1、B5 | build-and-test | Met |
| FR1.2 | requirements.md | 読み込み直さずに一覧に出る、開き直しても同じ | そのとおり | Chromium B6、B9 | build-and-test | Met |
| FR1.3 | requirements.md | 2回目は AI を呼ばない | 呼ばない | `test/app.test.js`（Node）、Chromium B6 | build-and-test | Met |
| FR1.4-a | requirements.md | AI への指示に書いてある | 書いてある | `server/commenter.js`、`test/commenter.test.js` | build-and-test | Met |
| FR1.4-b | requirements.md | 本番の10枚以上で触れた文が0 | まだ | 本番で試す | deployment-execution | Unverified |
| FR2 | requirements.md | スマホ、中央端末、履歴に出る | 出た | Chromium B1、B9 | build-and-test | Met |
| FR2.1 | requirements.md | できていないときは何も出ない | 出ない | `test/comments.test.js`（Node）、Chromium B3 | build-and-test | Met |
| FR2.2 | requirements.md | 点数の計算を変えない | 差分なし | `public/js/scoring.js` の差分なし | build-and-test | Met |
| NFR1 | requirements.md | 4つの失敗でも中央端末まで終わる、エラーの文なし | そのとおり | Chromium B7、B8 | build-and-test | Met |
| NFR2-a | requirements.md | 待つ間も撮れる、12秒で打ち切り | 撮れた、11.0秒 | Chromium B5、B7 | build-and-test | Met |
| NFR2-b | requirements.md | 本番の半分以上が8秒以内 | まだ | 本番のログ | deployment-execution | Unverified |
| NFR3 | requirements.md | 1枚 0.3円以下（本番のトークン数） | まだ（見込みは約 0.14円以下） | 本番のログ | deployment-execution | Unverified |
| NFR4 | requirements.md | `jp.` だけ、ログに中身が出ない | そのとおり | `infra/test/stacks.test.js`、Chromium B12 | build-and-test | Met |
| NFR5 | requirements.md | 鍵がないと断る、ほかのモデルの権限なし、`<b>` は文字 | そのとおり | `test/app.test.js`、`infra/test/stacks.test.js`（Node）、Chromium B4 | build-and-test | Met |
| NFR6 | requirements.md | 空にすると止まる、替える場所が限られる | そのとおり | `test/lambda.test.js`、`infra/test/stacks.test.js` | build-and-test | Met |

## 準備の状態

- ビルド：できる。テスト：通っている。
- 配る準備：本人が Bedrock の画面で Haiku 5.5 の利用登録をすれば、配れる。登録の前に配っても、ひとことが出ないだけで、ほかは動く。

## 残っていること

- 本番に出したあと、写真を10枚以上試して、残りの3つを確かめる（12月27日まで）。合わなければ `infra/config.js` の設定で止める。
