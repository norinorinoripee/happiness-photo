# テストの結果（Test Results）— AWS へのデプロイ

実行日時：2026-12-24（UTC）、ブランチ `claude/sweet-volta-tib72a`、コミット `743a45e`（Code Generation の Part C の直しを含む）。実行した場所：Node.js v22.23.5（Linux）。AWS の上では動かしていない。1回目は 2026-12-20 にコミット `7e7d568` で行い、Part C でコードが変わったので、すべてのコマンドを動かし直した。

## ビルド

| コマンド | 終了コード | 結果 |
|---|---|---|
| `npm ci` | 0 | 成功。本番の依存の脆弱性 0 件 |
| `npm ci --prefix infra` | 0 | 成功。脆弱性 0 件 |
| `node scripts/build-lambda.js` | 0 | 成功。「Lambda の荷物を作りました: .lambda-build/（board.html、qr.html、team.html）」、約 40MB |
| `npx cdk synth --quiet -c account=123456789012 -c hostedZoneId=Z0123456789TESTZONE -c budgetEmail=budget@example.com`（`infra/` の中で） | 0 | 成功。`HappinessPhotoCert`、`HappinessPhotoData`、`HappinessPhotoApp` を合成。「84 feature flags are not configured」は情報の表示 |
| `bash -n infra/bootstrap/setup.sh` | 0 | 構文の誤りなし |
| `npm audit --omit=dev --audit-level=high` | 0 | 脆弱性 0 件 |
| `npm run build:mock` | 0 | 成功（Pages のモックが今までどおり作れる） |

## テスト

| コマンド | 終了コード | 件数 | 成功 | 失敗 | 飛ばし |
|---|---|---|---|---|---|
| `node --test test/lambda.test.js test/aws-store.test.js test/app.test.js test/store.test.js`（Code Generation の単体テストのコマンド） | 0 | 35 | 35 | 0 | 0 |
| `npm test`（プロジェクト全体） | 0 | 42 | 42 | 0 | 0 |
| `node --test infra/test/stacks.test.js` | 0 | 13 | 13 | 0 | 0 |

失敗したテストはない。PR #3 の GitHub Actions の「テスト」（`test.yml`）も、同じコミット `743a45e` で成功している。

## カバレッジ（プロジェクト全体の下限）

コマンド（1回、プロジェクト全体で）：

```bash
node --test --experimental-test-coverage --test-coverage-include='server/**' --test-coverage-lines=80 "test/**/*.test.js"
```

終了コード 0（42件すべて成功、下限 80% を満たす）。道具：Node.js 標準のカバレッジ（`--experimental-test-coverage`）。報告は標準出力（ファイルには書いていない）。

| ファイル | 行 % | 分岐 % | 関数 % |
|---|---|---|---|
| `server/app.js` | 96.98 | 89.52 | 100.00 |
| `server/aws-store.js` | 98.83 | 85.96 | 92.31 |
| `server/lambda.js` | 93.07 | 92.59 | 87.50 |
| `server/store.js` | 89.47 | 83.87 | 85.71 |
| 全体 | **95.73** | 88.18 | 93.75 |

カバレッジから外す印（pragma）は使っていない。

## 確かめ表（Target Verification Matrix）

`build-and-test-summary.md` の確かめ表の最終版です（同じもの）。

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| NFR5.1 | nfr-requirements/tech-stack-decisions.md、Testing Contract | `server/` の行カバレッジ 80% 以上 | 95.73% | 上のカバレッジのコマンド（終了コード 0） | build-and-test | Met |
| TC-CI | Testing Contract「Run the selected tests in CI before merge.」 | pull request で CI がテストを動かし、通ってからマージ | — | `aidlc-state.md` で ci-pipeline が `[ ]`（これから） | ci-pipeline | N/A（CI Pipeline, later in this plan, sets up CI to run these tests before merge） |
| TC-VOL | Testing Contract（Standard） | 部品ごとに 5〜8 件、単体と結合 | Lambda の入口 7、AWS の置き場 9、アプリ 12、手元の置き場 7、CDK 13（10 件に、Part C の直しを確かめる 3 件を足した） | 上のテストの表 | build-and-test | Met |
| NFR2.1 | nfr-requirements/performance-requirements.md | 4MB ちょうどで 201、4MB+1 バイトで 400「4MB まで」、JSON 5.8MB | 2件とも期待どおり | `test/app.test.js`（Node） | build-and-test | Met |
| NFR2.2 | performance-requirements.md | 413 などでも撮影ページが「もう一度 おくる」を出す | コードを読んで確かめた。ブラウザでは動かしていない | `code-summary.md` の Step 17、`public/js/team.js` | deployment-execution（30分テスト） | Unverified |
| NFR2.4 | performance-requirements.md | 部品とモデルを Lambda を通さず CloudFront から配る | CloudFront の振り分けの合成を確かめた | `infra/test/stacks.test.js`（Node） | deployment-execution（本番で Lambda のログに出ないこと） | Unverified |
| NFR2.6 | performance-requirements.md | Lambda 512MB、15秒、arm64、nodejs22.x | テンプレートで確かめた。時間切れ 0回は本番でしか分からない | `infra/test/stacks.test.js` | deployment-execution（30分テスト） | Unverified |
| NFR3.1・NFR3.2 | scalability-requirements.md | 混み合いの失敗 0回、流量の上限 20/40 | 上限はテンプレートで確かめた | `infra/test/stacks.test.js` | deployment-execution（30分テスト） | Unverified |
| NFR3.3 | reliability-requirements.md | 12月28日までに本番で30分テスト、中断 0回 | まだ行っていない | — | deployment-execution | Unverified |
| NFR3.5 | reliability-requirements.md | 写真の S3 のバージョニング、DynamoDB の削除保護、新しい版を配っても写真が残る | 設定はテンプレートで確かめた。配り直しで残ることは本番で | `infra/test/stacks.test.js` | deployment-execution | Unverified |
| NFR3.6 | reliability-requirements.md | 4枚同時に送っても4枚残り、番号が重ならず、別の Lambda の一覧に出る | 期待どおり（8回くり返して8回とも） | `test/aws-store.test.js`（Node、差し替えの DynamoDB） | build-and-test | Met |
| NFR3.7・NFR3.8・NFR3.9 | reliability-requirements.md | 配る処理を1本ずつ、失敗したら前の版、スモークテスト | ワークフローを読んで確かめた。動かしていない | `.github/workflows/deploy-aws.yml` | deployment-pipeline、deployment-execution | Unverified |
| NFR4.1 | security-requirements.md | 鍵が違えば 404 | 期待どおり | `test/app.test.js`、`test/lambda.test.js`（Node） | build-and-test | Met |
| NFR4.2・NFR4.5・NFR4.6 | security-requirements.md | S3 を公開しない、HTTPS だけ・TLS 1.2 以上、鍵入りのパスをキャッシュしない | テンプレートで確かめた | `infra/test/stacks.test.js` | environment-provisioning（本番で 403、HTTP→HTTPS） | Unverified |
| NFR4.3・NFR4.4 | security-requirements.md | 鍵は SSM、ログと返事に鍵が出ない | 期待どおり | `test/lambda.test.js`（Node） | build-and-test | Met |
| NFR4.7・NFR4.8 | security-requirements.md | OIDC の `sub` を `main` に限る、権限は必要なものだけ | テンプレートで確かめた。R-01（予算の宛先の読み取り）と R-02（CDK の準備の名前）は Part C で直した。実際に足りるかは本番で | `infra/test/stacks.test.js` | environment-provisioning | Unverified |
| NFR1.2〜NFR1.5、NFR6.4 | scalability-requirements.md、observability-requirements.md | 時間で課金される資源なし、月 500 円以下、予算 3 ドルとメール、ログ 30日 | 資源の種類・予算・ログの期間はテンプレートで確かめた。請求額は本番で | `infra/test/stacks.test.js` | observability-setup、deployment-execution | Unverified |
| FR3 | requirements.md | QR が `https://photo.ntalab.foo/e/<鍵>/team/<番号>` を開く | `PUBLIC_BASE_URL` で URL を作ることは確かめた | `test/app.test.js`（Node） | deployment-execution | Unverified |
| FR7 | requirements.md | Pages のモックの公開が壊れない | `npm run build:mock` 成功、`pages-mock.yml` は変更なし | 上のビルドの表 | deployment-execution（`main` へのマージで両方が成功） | Unverified |

ブラウザの動きにかかわる目標（NFR2.2、FR3 のうち QR を読んで開くこと）は、Node でしか確かめていない。本物のブラウザ（スマホ）での確かめは、本番の30分テストで行う。

## 失敗の扱い

- 失敗したコマンドはない。`Not Met` の目標もない。
- `Unverified` の目標が 12 行ある（1回目の記録に「14 行」と書いたのは数え間違い。表の行は1回目から同じ）。どれも、本番の AWS（またはスマホのブラウザ）でしか確かめられないもので、この計画の後の段階（Environment Provisioning、Deployment Pipeline、Deployment Execution、Observability Setup）が受け持つ。ここでは AWS に入れないため、直す方法がない（コードやテストの設定の誤りではない）。
- そのため、失敗の手順のうち「直してやり直す」はない。本人に「この失敗を受け入れて進むか」を聞いた。
- 本人の答え：**Accept failure**（2026-12-20、1回目）。`Unverified` の行は、後の段階が本番で確かめる。
- 2回目（2026-12-24）も、残った目標と理由は1回目とまったく同じなので、同じ問いはくり返さず、承認の場面で残りを示して確かめる。
