# Build and Test のまとめ — セッションの管理

## 結果

- ビルド、テスト（アプリ133件、AWS の構成15件）、ブラウザの確かめが、すべて通った。
- テスト方針は Minimal なので、結合・性能・セキュリティのテストの手順書は作らない。

## Target Verification Matrix

B の番号は `test-results.md` の表。

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| COV-server | team.md Testing Posture | 行カバレッジ 80% 以上 | 98.01% | `npm run test:coverage` | build-and-test | Met |
| SUITE | Testing Contract | 全部のテストが通る | 133件と15件が成功、失敗 0 | `test-results.md` | build-and-test | Met |
| FR1 | requirements.md | 管理の鍵がないと 404 | そのとおり | `test/app.test.js` | build-and-test | Met |
| FR1.1 | requirements.md | 鍵を覚える、忘れる、今までの URL を貼れる | そのとおり | `test/kanri-key.test.js`、B1 | build-and-test | Met |
| FR2 | requirements.md | いくつでも作れ、URL が別 | そのとおり | `test/app.test.js`、`test/aws-store.test.js` | build-and-test | Met |
| FR3、FR3.1 | requirements.md | ほかのセッションの写真が出ない。管理はできない | そのとおり | `test/app.test.js` | build-and-test | Met |
| FR4 | requirements.md | 閉じると送れず、見られる | そのとおり | `test/app.test.js`、B1 | build-and-test | Met |
| FR4.1、FR4.2 | requirements.md | 知らせが出る。また開くと自動で戻り、送り直せる | そのとおり | B1 | build-and-test | Met |
| FR5 | requirements.md | 前の URL は 404、写真は残る | そのとおり | `test/app.test.js`、B1 | build-and-test | Met |
| FR6 | requirements.md | 前の写真が「これまでのテスト」だけに出て、書きかわらない | そのとおり | `test/aws-store.test.js`、`test/store.test.js` | build-and-test | Met |
| FR7 | requirements.md | 3つのページに名前が出る | 出た | B1 | build-and-test | Met |
| NFR1 | requirements.md | 鍵がログと返事に出ない | 出ない | `test/app.test.js`、B1 | build-and-test | Met |
| NFR2 | requirements.md | 閉じるのと送信が重なっても写真が増えない | 増えない | `test/aws-store.test.js`（差し替えの DynamoDB） | build-and-test | Met |
| NFR3 | requirements.md | 今あるテストが通り、構成が変わらない | そのとおり | `npm test`、`cdk synth` | build-and-test | Met |
| NFR4 | requirements.md | 3つの幅ではみ出さない | はみ出さない | B1 | build-and-test | Met |

## 準備の状態

- ビルド：できる。テスト：通っている。配る準備：できている。

## 残っていること

- 配ったあとに、管理の鍵を入れ替える。
- 本番で、作る・閉じる・開く・作り直すを通す。本物のスマホで撮る。
