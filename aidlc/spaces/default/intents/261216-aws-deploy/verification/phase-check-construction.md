# Construction → Operation の確かめ（Phase Check）— AWS へのデプロイ

確かめた日：2026-12-20。確かめた段階：CI Pipeline（Step 5）。

## 確かめたこと

| 項目 | 結果 | 根拠 |
|---|---|---|
| Unit がすべて作られ、テストされている | 合格。Unit 分けはない（infra の範囲）。Code Generation の1回の作業ですべて作り、Build and Test でテストした | `construction/code-generation/code-summary.md`、`construction/build-and-test/test-results.md` |
| Code Generation の追跡表に未解決の行がない | 合格。`traceability.json` に GAP の行はない（N/A は NFR3.3 の1行で、理由つき） | `construction/code-generation/traceability.json` |
| 要件の追跡（FR/NFR）の関門が通っている | 合格。作られていない要件 0件、ほかに渡された要件 0件 | `construction/build-and-test/cross-unit-traceability.md` |
| CI の関門が、Build and Test のビルドとテストのコマンドを強制している | 合格。`npm audit`、`npm test`、カバレッジ、`infra` のテスト、`cdk synth` が「テスト」の段階4〜9にあり、マージの前と配る前に動く | `construction/ci-pipeline/ci-config.md`、`quality-gates.md`、`.github/workflows/test.yml` |

## 残っていること（Operation が受け持つ）

- Build and Test の確かめ表の `Unverified` 14行（本番の AWS とスマホのブラウザでしか確かめられないもの）。本人が「Accept failure」で受け入れ済み。受け持つ段階は build-and-test-summary.md のとおり。
- Code Generation のレビューで受け入れた指摘のうち、R-01（予算の宛先を配る側が SSM から読めないおそれ）と R-02（ほかの CDK の準備を上書きするおそれ）を、最初の配布の前に Environment Provisioning で確かめる。

## 判定

**合格**。Operation に進める。

- [x] 確かめた（AI-DLC）
- [ ] 本人の承認（CI Pipeline の承認で行う）
