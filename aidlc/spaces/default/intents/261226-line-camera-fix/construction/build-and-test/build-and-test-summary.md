# Build and Test のまとめ — アプリの中で開いたときのカメラと、ページが落ちる件

## 結果

- ビルド、テスト（アプリ137件、AWS の構成15件）、ブラウザの確かめ8項目が、すべて通った。
- テスト方針は Minimal なので、結合・性能・セキュリティのテストの手順書は作らない。

## Target Verification Matrix

B の番号は `test-results.md` の表。

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| COV-server | team.md Testing Posture | 行カバレッジ 80% 以上 | 98.01% | `npm run test:coverage`、終了コード 0 | build-and-test | Met |
| SUITE | Testing Contract | 全部のテストが通る | 137件と15件が成功、失敗 0 | `test-results.md` | build-and-test | Met |
| FR1 | requirements.md | URL と QR の中身に印が付く | 付いた | `test/app.test.js`（Node） | build-and-test | Met |
| FR1.1 | requirements.md | 印があってもなくても動く | 動いた | `test/app.test.js`、Chromium B1、B7 | build-and-test | Met |
| FR2 | requirements.md | Android のアプリの中だけ案内を出す | そのとおり | `test/device.test.js`、Chromium B2 | build-and-test | Met |
| FR2.1 | requirements.md | 案内が出ても撮れる。閉じると消える | そのとおり | Chromium B3 | build-and-test | Met |
| FR3 | requirements.md | AI の GPU のメモリが 10MB 以下、点数は同じ | 2MB、同じ | Chromium B5 | build-and-test | Met |
| FR3.1 | requirements.md | 落ちたあとだけ軽くする | そのとおり（落ちた状態をまねて） | `test/device.test.js`、Chromium B6 | build-and-test | Met |
| NFR1 | requirements.md | 今あるテストが通る | 通った | `npm run test:coverage`（Node） | build-and-test | Met |
| NFR2 | requirements.md | 幅 320、390 で重ならず、はみ出さない | そのとおり | Chromium B4 | build-and-test | Met |

## 準備の状態

- ビルド：できる。テスト：通っている。配る準備：できている。

## 残っていること

- 本番に出したあと、お姉さんのスマホで、LINE から開くことと、撮って落ちないことを見る。
