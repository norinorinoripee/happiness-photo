# Build and Test のまとめ — 履歴、お題、点数発表の演出

## 結果

- ビルド、単体テスト 72件、ブラウザの確かめ 18項目が、すべて通った。
- テスト方針は Minimal なので、結合・性能・セキュリティのテストの手順書は作らない。届いたお題の確かめ（NFR5）は単体テストに入っている。

## Target Verification Matrix

B の番号は `test-results.md` の表。

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| COV-server | team.md Testing Posture | 行カバレッジ 80% 以上 | 95.98% | `npm run test:coverage`、終了コード 0 | build-and-test | Met |
| SUITE | Testing Contract | 全部のテストが通る | 72件成功、失敗 0 | 同上 | build-and-test | Met |
| FR1 | requirements.md | お題が出て、ボタンで変わる | そのとおり | Chromium B6 | build-and-test | Met |
| FR1.1 | requirements.md | 20回重ならない、撮ると次に変わる | そのとおり | Chromium B6、`test/topics.test.js` | build-and-test | Met |
| FR1.2 | requirements.md | 設定を変えるとお題が変わる | 変わった | `test/app.test.js`（Node）、Chromium B6 で設定のお題が出る | build-and-test | Met |
| FR1.3 | requirements.md | 中央端末と履歴に出る、お題なしも並ぶ | そのとおり | Chromium B4、B6、B10 | build-and-test | Met |
| FR1.4 | requirements.md | 点数の計算を変えない | 差分なし | `git diff 88b50b7 -- public/js/scoring.js` | build-and-test | Met |
| FR2 | requirements.md | 4秒以内、判定と同じ、一の位が先 | 3.39〜3.41秒、一致 | Chromium B1 | build-and-test | Met |
| FR2.1 | requirements.md | 0・7・100点が正しい | そのとおり | Chromium B1、`test/effects.test.js` | build-and-test | Met |
| FR2.2 | requirements.md | 1枚は8秒以内、4枚同時も全部出る | 6.0〜6.3秒、4枚とも出た | Chromium B10、B11 | build-and-test | Met |
| FR2.3 | requirements.md | 途中で次を撮っても前が残らない | 残らない | Chromium B8 | build-and-test | Met |
| FR3 | requirements.md | 自分のチームだけ、開き直しても出る | そのとおり | Chromium B4、B9 | build-and-test | Met |
| FR3.1 | requirements.md | はじめに6枚、同時に1枚まで | 6枚、1枚 | Chromium B4 | build-and-test | Met |
| FR3.2 | requirements.md | 発表の前に履歴へ出ない | 出ない | Chromium B2、B13 | build-and-test | Met |
| FR3.3 | requirements.md | 押すと開き、押すと閉じる | そのとおり | Chromium B5 | build-and-test | Met |
| NFR1 | requirements.md | どれが失敗しても撮影と送信ができる | できた | Chromium B12 | build-and-test | Met |
| NFR2 | requirements.md | 発表の途中で送信が始まる | 始まった | Chromium B2 | build-and-test | Met |
| NFR3 | requirements.md | 「動きを減らす」で回らない | そのとおり | Chromium B14 | build-and-test | Met |
| NFR4 | requirements.md | 依存が増えない、外から読まない | 差分なし、外部 0 | `package.json` の差分なし、Chromium B18 | build-and-test | Met |
| NFR5 | requirements.md | 不正なお題は 400、`<b>` は文字のまま | そのとおり | `test/app.test.js`（Node）、Chromium B7 | build-and-test | Met |
| NFR6 | requirements.md | `Cache-Control: private, no-store` | そのまま | B16 | build-and-test | Met |

## 準備の状態

- ビルド：できる。テスト：通っている。配る準備：できている（`main` へのマージで本番に出る。12月27日まで）。

## 残っていること

- 実機での見た目と重さ。本番に出したあとの30分テストで見る。
