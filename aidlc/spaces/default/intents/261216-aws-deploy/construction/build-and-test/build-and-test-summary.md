# ビルドとテストのまとめ（Build and Test Summary）— AWS へのデプロイ

出典：`construction/code-generation/`（code-generation-plan.md、unit-test-instructions.md、code-summary.md）、`construction/nfr-requirements/`、`construction/nfr-design/`、`construction/infrastructure-design/`。

## 全体の状態

| 項目 | 状態 |
|---|---|
| ビルド | 成功（依存、Lambda の荷物、`cdk synth`、`setup.sh` の構文、Pages のモック） |
| テスト | 成功（プロジェクト全体 42件、CDK 13件。失敗 0。2026-12-24 に Part C の直しのあとで全部動かし直した） |
| カバレッジ | `server/` の行 95.73%（下限 80%） |
| AWS での確かめ | まだ（この環境から AWS に入れない。後の段階が受け持つ） |

## 用意したテストの種類

| 種類 | ファイル | どこで動くか |
|---|---|---|
| 単体テスト | `test/*.test.js`、`infra/test/stacks.test.js`（Code Generation の `unit-test-instructions.md`） | Node |
| 結合テスト | `integration-test-instructions.md`（手元：Lambda の入口〜置き場、置き場〜S3・DynamoDB の差し替え、スタック同士。本番：OIDC、CloudFront〜Lambda、スマホ〜中央端末） | 手元は Node、本番は AWS とスマホのブラウザ |
| 性能・セキュリティのテスト | 作らない（テスト方針 Standard。本番の30分テストと、テンプレートのテストで見る） | — |

## カバレッジの目標

- プロジェクト全体：`server/` の行カバレッジ 80% 以上（Testing Contract、team.md）。結果 95.73%。
- Unit 分けはない（infra の範囲）。
- 画面の JS（`public/js/`）と CDK のコード（`infra/`）は測る対象に入れない。

## Target Verification Matrix

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| NFR5.1 | nfr-requirements/tech-stack-decisions.md、Testing Contract | `server/` の行カバレッジ 80% 以上 | 95.73% | test-results.md のカバレッジのコマンド（終了コード 0） | build-and-test | Met |
| TC-CI | Testing Contract「Run the selected tests in CI before merge.」 | pull request で CI がテストを動かし、通ってからマージ | — | `aidlc-state.md` で ci-pipeline が `[ ]` | ci-pipeline | N/A（CI Pipeline, later in this plan, sets up CI to run these tests before merge） |
| TC-VOL | Testing Contract（Standard） | 部品ごとに 5〜8 件、単体と結合 | 7、9、12、7、13 件 | test-results.md のテストの表 | build-and-test | Met |
| NFR2.1 | performance-requirements.md | 4MB で 201、4MB+1 で 400、JSON 5.8MB | 期待どおり | `test/app.test.js`（Node） | build-and-test | Met |
| NFR2.2 | performance-requirements.md | 413 などでも「もう一度 おくる」 | コードで確認、ブラウザ未実行 | code-summary.md Step 17 | deployment-execution | Unverified |
| NFR2.4 | performance-requirements.md | 部品とモデルを CloudFront から | テンプレートで確認 | `infra/test/stacks.test.js` | deployment-execution | Unverified |
| NFR2.6 | performance-requirements.md | 512MB・15秒・arm64、時間切れ 0回 | テンプレートで確認 | `infra/test/stacks.test.js` | deployment-execution | Unverified |
| NFR3.1・NFR3.2 | scalability-requirements.md | 混み合いの失敗 0回、20/40 | テンプレートで確認 | `infra/test/stacks.test.js` | deployment-execution | Unverified |
| NFR3.3 | reliability-requirements.md | 12/28 までの30分テストで中断 0回 | 未実施 | — | deployment-execution | Unverified |
| NFR3.5 | reliability-requirements.md | 配り直しても写真が残る | 設定をテンプレートで確認 | `infra/test/stacks.test.js` | deployment-execution | Unverified |
| NFR3.6 | reliability-requirements.md | 同時に送っても失われず番号が重ならない | 期待どおり | `test/aws-store.test.js`（Node） | build-and-test | Met |
| NFR3.7・NFR3.8・NFR3.9 | reliability-requirements.md | 1本ずつ、失敗で前の版、スモークテスト | ワークフローを読んで確認 | `deploy-aws.yml` | deployment-pipeline、deployment-execution | Unverified |
| NFR4.1 | security-requirements.md | 鍵が違えば 404 | 期待どおり | `test/app.test.js`、`test/lambda.test.js`（Node） | build-and-test | Met |
| NFR4.2・NFR4.5・NFR4.6 | security-requirements.md | 非公開の S3、HTTPS・TLS 1.2+、キャッシュしない | テンプレートで確認 | `infra/test/stacks.test.js` | environment-provisioning | Unverified |
| NFR4.3・NFR4.4 | security-requirements.md | 鍵は SSM、ログと返事に出ない | 期待どおり | `test/lambda.test.js`（Node） | build-and-test | Met |
| NFR4.7・NFR4.8 | security-requirements.md | OIDC を `main` に限る、最小の権限 | テンプレートで確認 | `infra/test/stacks.test.js` | environment-provisioning | Unverified |
| NFR1.2〜NFR1.5、NFR6.4 | scalability・observability-requirements.md | 時間課金なし、月 500 円以下、予算 3 ドル、ログ 30日 | テンプレートで確認、請求額は未確認 | `infra/test/stacks.test.js` | observability-setup、deployment-execution | Unverified |
| FR3 | requirements.md | QR が自分のドメインの URL | `PUBLIC_BASE_URL` は確認 | `test/app.test.js`（Node） | deployment-execution | Unverified |
| FR7 | requirements.md | Pages のモックが壊れない | `npm run build:mock` 成功 | test-results.md のビルドの表 | deployment-execution | Unverified |

## 準備ができているか

| 項目 | 判定 |
|---|---|
| ビルドできる | はい |
| テストが通る | はい（手元と PR の CI） |
| 配れる | まだ。本人の CloudShell での準備（`setup.sh`）、GitHub の変数3つ、ブランチ保護が要る（Environment Provisioning） |

## 残っていること

- `Unverified` が 12 行（本番の AWS とスマホのブラウザでしか確かめられないもの）。受け持つ段階は表のとおり。
- Code Generation のレビューの R-01（予算の宛先を配る側が SSM から読めないおそれ）と R-02（ほかの CDK の準備を上書きするおそれ）は、Part C で直した（コミット `db66c1e`）。本番の AWS で実際に通ることは、Environment Provisioning と最初の配布で確かめる。
- ブラウザの動き（NFR2.2、FR3 の QR を読んで開くこと）は Node でしか確かめていない。スマホでの確かめは本番の30分テストで行う。
