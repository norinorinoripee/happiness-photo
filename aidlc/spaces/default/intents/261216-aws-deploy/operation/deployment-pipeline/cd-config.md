# 配る仕組みの設定（CD Config）— AWS へのデプロイ

出典：`construction/ci-pipeline/ci-config.md`、`construction/ci-pipeline/quality-gates.md`、`construction/infrastructure-design/infrastructure-specification.md`、`construction/infrastructure-design/cicd-pipeline.md`、`.github/workflows/deploy-aws.yml`、この段階の質問ファイル `deployment-pipeline-questions.md`（DPQ<n>）。

## 環境の段階（DPQ2、DPQ3）

| 環境 | どこ | いつ配るか | 配る前の関門 | 人の承認 |
|---|---|---|---|---|
| 本番（prod）だけ | AWS 東京 `ap-northeast-1`（証明書だけ `us-east-1`）、`https://photo.ntalab.foo` | `main` への push（pull request のマージ）、または手での実行 | 「テスト」（quality-gates.md の段階4〜9） | 置かない。pull request のマージが本番に出す判断（team.md の Deployment） |

ステージングはありません（team.md の Deployment）。Pages のモック（`pages-mock.yml`）は本番とは別に、同じマージで公開されます（要件 FR7）。

## 「AWS に配る」（`.github/workflows/deploy-aws.yml`）

起動：`main` への push、`workflow_dispatch`（`ref` に配るコミットを入れられる。空なら `main` の最新）。

権限：`contents: read`、`id-token: write`（OIDC の証明をもらうため）。Secrets はアカウントの番号だけに使う（ログで伏せるため）。AWS のアクセスキーは使わない。

同時に動かさない：`concurrency: { group: deploy-production, cancel-in-progress: false }`（NFR3.7）。

| 順番 | ジョブ・段階 | 中身 | 失敗したら |
|---|---|---|---|
| 1 | テスト | `test.yml` を `workflow_call` で呼ぶ（`ref` のコミットで） | 配らない |
| 2 | 配るコミットを記録 | コミットのハッシュをログと実行の概要に出す（NFR6.5） | — |
| 3 | GitHub の Secrets と変数を確かめる | Secrets の `AWS_ACCOUNT_ID` が12桁の数字だけでないとき、変数 `HOSTED_ZONE_ID` がないときに止める | AWS には何もしない |
| 4 | 依存を入れる | `npm ci`、`npm ci --prefix infra` | 止まる |
| 5 | AWS に入る | `aws-actions/configure-aws-credentials@v4`（OIDC、ロールの ARN は Secrets のアカウントの番号から組み立てる、`mask-aws-account-id: true`、セッション名に実行の番号） | 止まる（ロールの信頼の設定を確かめる） |
| 6 | 予算アラートの宛先を読む | SSM の `/happiness-photo/budget-email` を配る用のロールで読み、ログに出ないように伏せて（`::add-mask::`）、CDK に `-c budgetEmail` で渡す（Code Generation の R-01 の直し） | 止まる（`setup.sh` を実行したか確かめる） |
| 7 | Lambda の荷物 | `node scripts/build-lambda.js` | 止まる |
| 8 | 初回かどうか | `HappinessPhotoApp` の出力 `AssetsBucketName` があるか | — |
| 9 | （初回だけ）スタックを配る | `npx cdk deploy HappinessPhotoCert HappinessPhotoData HappinessPhotoApp --require-approval never`（アカウント、ホストゾーン、予算の宛先を `-c` で渡す） | CloudFormation が自動で戻す |
| 10 | 部品を S3 に書く | `aws s3 sync` で `static/js`、`static/css`（`max-age=300`）、`vendor/face-api/dist`、`model`（`max-age=604800`）。`--delete` なし | 止まる。Lambda は前のまま |
| 11 | （2回目から）スタックを配る | 9 と同じコマンド | CloudFormation が自動で戻す |
| 12 | キャッシュを消す | `aws cloudfront create-invalidation --paths '/static/*'` | 止まる。部品が最大1日古いまま |
| 13 | スモークテスト | `/api/healthz` が `{"ok":true}` かつ `/static/js/team.js` が 200。10秒おきに最大30回 | Actions が失敗になる（rollback-runbook.md） |

時間の上限：配るジョブは 60分。

## 使う GitHub の変数と AWS の値

| 名前 | 置き場 | 作る人 |
|---|---|---|
| `AWS_ACCOUNT_ID` | GitHub の Secrets（公開のログに出さないため。2026-12-24 に変数から移した） | 本人（`setup.sh` が値を表示する） |
| `HOSTED_ZONE_ID` | GitHub の Variables | 本人（`setup.sh` が値を表示する） |
| `/happiness-photo/event-key`（SecureString） | AWS の SSM | `setup.sh` |
| `/happiness-photo/budget-email` | AWS の SSM | `setup.sh`（本人がメールを入れる）。読むのは配る用のロール |
| CDK の準備（スタック `HappinessPhotoCDKToolkit`、識別子 `hpphoto`） | AWS の東京と `us-east-1` | `setup.sh`。ほかの CDK アプリの準備とは別に作る（Code Generation の R-02 の直し） |

## 機能の切り替えスイッチ（DPQ5）

使いません。光り方とチームの名前は、今までどおり `config/glow.json`、`config/teams.json` を pull request で変えて配ります。

## 環境の段階の表（まとめ）

| 段階 | 関門 | 自動か |
|---|---|---|
| pull request | 「テスト」（脆弱性、テスト、カバレッジ 80%、CDK のテストと合成） | 自動 |
| `main` へのマージ | ブランチ保護で「テスト」が必須。マージするのは本人 | 人 |
| 本番に配る | 「テスト」→ OIDC → 部品 → スタック → 無効化 → スモークテスト | 自動 |
