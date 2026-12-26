# Build and Test のまとめ — 試しで見つかった7つの修正

## 結果

- ビルド、テスト（アプリ98件、AWS の構成15件）、ブラウザの確かめ13項目が、すべて通った。
- テスト方針は Minimal なので、結合・性能・セキュリティのテストの手順書は作らない。

## Target Verification Matrix

B の番号は `test-results.md` の表。

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| COV-server | team.md Testing Posture | 行カバレッジ 80% 以上 | 96.97% | `npm run test:coverage`、終了コード 0 | build-and-test | Met |
| SUITE | Testing Contract | 全部のテストが通る | 98件と15件が成功、失敗 0 | `test-results.md` | build-and-test | Met |
| FR1 | requirements.md | 送れなかったとき、知らせ、点数、2つのボタンが見える | 2つの画面で見えた | Chromium B3 | build-and-test | Met |
| FR1.1 | requirements.md | 送れた知らせと点数、次にひとことと点数が見える | 見えた | Chromium B1、B2 | build-and-test | Met |
| FR2 | requirements.md | 2枚とも1回ずつ届く、1枚断られてもほかは届く | そのとおり | `test/outbox.test.js`（Node）、Chromium B4、B6、B7 | build-and-test | Met |
| FR3 | requirements.md | 撮影ページに漢字がない | ない | Chromium B5、B8 | build-and-test | Met |
| FR4 | requirements.md | 前の結果が消え、撮り直しの知らせが出る | そのとおり | Chromium B5 | build-and-test | Met |
| FR5 | requirements.md | 「？0てん！」と出る | 出た | `test/effects.test.js`（Node）、Chromium B9 | build-and-test | Met |
| FR6 | requirements.md | 暗い下地があり、はみ出さない | そのとおり | Chromium B10 | build-and-test | Met |
| NFR1 | requirements.md | 今あるテストが通る、60文字のひとことが隠れない | そのとおり | Chromium B11、B13 | build-and-test | Met |
| NFR2 | requirements.md | 新旧が混ざっても送れる | 送れた | Chromium B12 | build-and-test | Met |

## 準備の状態

- ビルド：できる。テスト：通っている。配る準備：できている。

## 残っていること

- 本番に出したあと、本物のスマホで見る。
