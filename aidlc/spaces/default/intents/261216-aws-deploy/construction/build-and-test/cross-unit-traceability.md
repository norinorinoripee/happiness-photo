# 要件の追跡（Cross-Unit Traceability）— AWS へのデプロイ

`aidlc engine sensor-traceability --stage build-and-test` の出力から作りました。Unit 分けはない（infra の範囲）ので、すべて Code Generation の1回の作業で作ったものです。

**判定：合格（pass）。作られていない要件は 0 件。**

| ID | 作ったところ | 状態 |
|---|---|---|
| FR1.1 | `server/lambda.js` | 済 |
| FR1.2 | `infra/lib/app-stack.js` | 済 |
| FR2.1 | `server/aws-store.js` | 済 |
| FR3.1 | `infra/lib/cert-stack.js` | 済 |
| FR4.1 | `infra/bootstrap/github-oidc.yaml` | 済 |
| FR4.2 | `.github/workflows/test.yml` | 済 |
| FR4.3 | `.github/workflows/deploy-aws.yml` | 済 |
| FR4.4 | `server/lambda.js` | 済 |
| FR5 | `infra/bootstrap/setup.sh` | 済 |
| FR6.1 | `infra/lib/data-stack.js` | 済 |
| FR7 | `.github/workflows/pages-mock.yml`（変更なし） | 済 |
| NFR1.1 | `infra/lib/app-stack.js` | 済 |
| NFR2（NFR2.1〜NFR2.6） | code-generation の NFR2.1〜NFR2.6 を通して | 済 |
| NFR3（NFR3.1〜NFR3.11） | code-generation の NFR3.1、NFR3.2、NFR3.4〜NFR3.11 を通して。NFR3.3（12/28 までの30分テスト）はコードの成果物がなく N/A：Build and Test と Deployment Execution で行う | 済 |
| NFR4（NFR4.1〜NFR4.10） | code-generation の NFR4.1〜NFR4.10 を通して | 済 |
| NFR5 | `.github/workflows/test.yml` | 済 |
| NFR6 | `server/app.js` | 済 |

作られていない要件（uncovered）：なし。ほかに渡された要件（handed_off）：なし。

この表は「作ったかどうか」の追跡です。本番で動くかどうかの確かめは、`build-and-test-summary.md` の確かめ表にあり、12 行が後の段階の受け持ちとして `Unverified` です。
