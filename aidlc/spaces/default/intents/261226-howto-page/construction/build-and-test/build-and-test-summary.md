# Build and Test のまとめ — 遊び方の説明ページ

## 結果

- ビルド、テスト（アプリ102件、AWS の構成15件）、ブラウザの確かめ3項目が、すべて通った。
- テスト方針は Minimal なので、結合・性能・セキュリティのテストの手順書は作らない。

## Target Verification Matrix

B の番号は `test-results.md` の表。

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| COV-server | team.md Testing Posture | 行カバレッジ 80% 以上 | 96.97% | `npm run test:coverage`、終了コード 0 | build-and-test | Met |
| SUITE | Testing Contract | 全部のテストが通る | 102件と15件が成功、失敗 0 | `test-results.md` | build-and-test | Met |
| FR1 | requirements.md | 鍵なしで 200、間違った鍵のほかのページは 404 | そのとおり | `test/howto.test.js`（Node） | build-and-test | Met |
| FR2 | requirements.md | 段階とボタンの名前が本物と同じ | 同じ | `test/howto.test.js`（Node） | build-and-test | Met |
| FR3 | requirements.md | 漢字がない | 0文字 | Chromium B1 | build-and-test | Met |
| FR4 | requirements.md | QR のページから開ける | 開けた | Chromium B2 | build-and-test | Met |
| FR5 | requirements.md | お試しページでも開ける | 開けた | Chromium B3 | build-and-test | Met |
| NFR1 | requirements.md | JS、外の URL、鍵がない | ない | `test/howto.test.js`（Node） | build-and-test | Met |
| NFR2 | requirements.md | 4つの幅で横にはみ出さない | はみ出さない | Chromium B1 | build-and-test | Met |
| NFR3 | requirements.md | 今あるテストが通る | 通った | `npm run test:coverage`（Node） | build-and-test | Met |

## 準備の状態

- ビルド：できる。テスト：通っている。配る準備：できている。

## 残っていること

- 本番に出したあと、本物のスマホで見る。
