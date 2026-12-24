# CI の設定（CI Config）— AWS へのデプロイ

出典：`construction/code-generation/code-summary.md`、`construction/build-and-test/build-and-test-summary.md`、`construction/build-and-test/test-results.md`、`construction/infrastructure-design/cicd-pipeline.md`、この段階の質問ファイル `ci-pipeline-questions.md`（CQ<n>）。

## ワークフローの一覧

| ワークフロー | ファイル | いつ動くか | AWS に入るか | この段階での変更 |
|---|---|---|---|---|
| テスト | `.github/workflows/test.yml` | pull request（すべて）、`deploy-aws.yml` からの呼び出し（`workflow_call`） | 入らない | `push: main` を外した（CQ4）。本番の依存の脆弱性のチェックを足した（CQ3） |
| AWS に配る | `.github/workflows/deploy-aws.yml` | `main` への push、手での実行（`ref` を選べる） | 入る（OIDC） | この段階では変更なし（予算の宛先を SSM から読んで渡す直しは Code Generation の Part C で入れた）。最初の段階で「テスト」を呼ぶ |
| Pages のモックを公開 | `.github/workflows/pages-mock.yml` | `main` への push、手での実行 | 入らない | 変更なし（要件 FR7） |

## 「テスト」の中身（順番どおり）

| 順番 | 段階 | コマンド | 失敗したら |
|---|---|---|---|
| 1 | 取り出し | `actions/checkout@v4`（呼び出しのときは `ref` のコミット） | 止まる |
| 2 | Node.js 22 と npm のキャッシュ | `actions/setup-node@v4`（`package-lock.json` と `infra/package-lock.json`） | 止まる |
| 3 | アプリの依存 | `npm ci` | 止まる |
| 4 | 本番の依存の脆弱性（新しく足した） | `npm audit --omit=dev --audit-level=high` | high 以上が1件でもあれば止まる |
| 5 | アプリのテスト | `npm test` | 1件でも失敗すれば止まる |
| 6 | カバレッジ | `node --test --experimental-test-coverage --test-coverage-include='server/**' --test-coverage-lines=80 "test/**/*.test.js"` | `server/` の行カバレッジが 80% 未満なら止まる |
| 7 | 構成の依存 | `npm ci --prefix infra` | 止まる |
| 8 | 構成のテスト | `node --test infra/test/stacks.test.js` | 1件でも失敗すれば止まる |
| 9 | 構成の合成 | `npx cdk synth --quiet -c account=123456789012 -c hostedZoneId=Z0123456789TESTZONE -c budgetEmail=budget@example.com -c lambdaBuildDir=test/fixtures/lambda`（`infra/` の中で） | 合成できなければ止まる |

権限は `contents: read` だけ。秘密の値も AWS の認証も使わない。

この内容は、Build and Test の `test-results.md` で手元で実行したコマンドと同じです（`npm audit` は Build and Test でも実行し、0件）。

## 成果物（CQ5）

成果物の置き場（ECR、CodeArtifact など）は使いません。Lambda の荷物は「AWS に配る」が `node scripts/build-lambda.js` で作り、CDK が自分の準備の S3 に置きます。画面の部品は部品の S3 に置きます（`deploy-aws.yml`、infrastructure-specification.md）。コミットのハッシュは「AWS に配る」のログに出ます（NFR6.5）。

## ブランチの保護（本人が GitHub の設定で行う）

`main` を、pull request の「テスト」が通らないとマージできないようにします（CQ3、team.md の Testing Posture「通ってからマージ」）。手順は `infra/README.md` にあり、Environment Provisioning でも一緒に確かめます。

1. GitHub のリポジトリの **Settings** → **Branches**（または **Rules** → **Rulesets**）を開く
2. `main` に規則を足す：**Require a pull request before merging** と **Require status checks to pass**（必須のチェックに「テスト / テスト」を選ぶ）
3. 保存する

「テスト」は pull request で一度動いたあとでないと選べないので、PR #3 で動いた今は選べます。

## 変えたファイル

| ファイル | 変えたところ |
|---|---|
| `.github/workflows/test.yml` | `on:` から `push: branches: [main]` を外した。「本番の依存の脆弱性のチェック（high 以上で失敗）」の段階を足した。冒頭の説明を合わせた。合成の段階の `-c budgetEmail=...`（テスト用の値）は Code Generation の Part C で足した |
