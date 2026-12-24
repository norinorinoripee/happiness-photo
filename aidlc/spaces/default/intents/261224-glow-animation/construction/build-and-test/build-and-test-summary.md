# Build and Test のまとめ — 光り方の強化

## 結果

- ビルド、単体テスト 55件、ブラウザの確かめ 15件が、すべて通った。
- テスト方針は Minimal なので、結合・性能・セキュリティのテストの手順書は作らない。サーバーと AWS は変えていない。

## Target Verification Matrix

B の番号は `test-results.md` の表。

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| COV-server | team.md Testing Posture | 行カバレッジ 80% 以上 | 95.73% | `npm run test:coverage`、終了コード 0 | build-and-test | Met |
| SUITE | Testing Contract | 前からのテストが通ったまま | 55件成功、失敗 0 | 同上 | build-and-test | Met |
| FR1 | requirements.md | 数え上げ 2秒以内、最後の数字が点数と同じ、送信を待たせない | 1.40〜1.42秒、一致、数え上げ中に送信 | Chromium B1 | build-and-test | Met |
| FR1.1 | requirements.md | 55点と80点で飾り、80点が多い | 14個と36個 | Chromium B1、`test/effects.test.js` | build-and-test | Met |
| FR1.2 | requirements.md | 89点では夜空なし、90点から出る | 境目どおり | Chromium B3、`test/glow.test.js` | build-and-test | Met |
| FR1.3 | requirements.md | 0点と39点で弱い光と「ほんのり」 | そのとおり | Chromium B1 | build-and-test | Met |
| FR1.4 | requirements.md | 続けても毎回出る、前の演出が残らない | そのとおり | Chromium B2、B4 | build-and-test | Met |
| FR2 | requirements.md | 大きく出て、6秒以内に一覧の先頭 | 約4.2秒 | Chromium B11 | build-and-test | Met |
| FR2.1 | requirements.md | 4枚同時でも4枚とも大きく出る | 4枚とも出た | Chromium B9 | build-and-test | Met |
| FR2.2 | requirements.md | 開き直しは一覧だけ | 大きな表示なし | Chromium B10 | build-and-test | Met |
| FR3 | requirements.md | 設定を変えると両方の画面で段階が変わる | 段階が変わった。両方の画面が同じ関数を使う | Chromium B13（中央端末）、`test/glow.test.js` | build-and-test | Met |
| NFR1 | requirements.md | 演出が失敗しても続く | 続いた | Chromium B8、B12 | build-and-test | Met |
| NFR2 | requirements.md | 飾りは6秒以内、100枚でも最後まで | そのとおり | Chromium B5、B10、B11 | build-and-test | Met |
| NFR3 | requirements.md | 「動きを減らす」で飾りなし、ボタンを押せる | そのとおり | Chromium B6、B7 | build-and-test | Met |
| NFR4 | requirements.md | 依存が増えない、外から読まない | 増えていない、外部への読み込み 0 | `package.json` の差分なし、Chromium B15 | build-and-test | Met |

## 準備の状態

- ビルド：できる。テスト：通っている。配る準備：できている（`main` へのマージで本番に出る）。

## 残っていること

- 実機での見た目と重さ。本番に出したあとの確かめと30分テストで見る。
