# コードのまとめ（Code Summary）— AWS へのデプロイ

計画 `code-generation-plan.md` の Step 1〜19 を作りました。コミットは2つです：`27254da`（Part A：端から端まで通る最小の版）、`7e7d568`（Part B：本物のアプリ）。

## 作ったファイル

| ファイル | 中身 |
|---|---|
| `infra/package.json`、`infra/package-lock.json`、`infra/cdk.json`、`infra/config.js` | CDK のプロジェクト（アプリとは別の依存）。ドメイン `photo.ntalab.foo`、ホストゾーン `ntalab.foo` などは `config.js` の1か所 |
| `infra/bin/app.js` | 3つのスタックを作る入口。`hostedZoneId`、`account` を CDK の文脈の値で受ける |
| `infra/lib/build.js` | Lambda の荷物のフォルダの場所を決める |
| `infra/lib/cert-stack.js` | `us-east-1` の証明書（DNS 確認） |
| `infra/lib/data-stack.js` | 写真の S3（非公開、バージョニング、古い版 30日・未完了のマルチパート 7日、RETAIN）、DynamoDB の表（オンデマンド、削除保護、RETAIN） |
| `infra/lib/app-stack.js` | 部品の S3（OAC）、Lambda、ロググループ 30日、HTTP API（20/40）、CloudFront、Route 53 の A/AAAA、AWS Budgets（3 ドル）、配る用のロールへの部品の S3 と無効化の許可（ARN で絞る） |
| `infra/bootstrap/github-oidc.yaml` | OIDC の ID プロバイダー、配る用のロール `happiness-photo-github-deploy`、CloudFormation の実行の管理ポリシー `happiness-photo-cfn-exec` |
| `infra/bootstrap/setup.sh` | CloudShell で一度だけ実行する準備（ホストゾーンの確認、OIDC とロール、東京と `us-east-1` の CDK の準備、鍵の作成、予算の宛先、GitHub の変数の表示）。何度実行しても同じ結果 |
| `infra/test/stacks.test.js`、`infra/test/fixtures/lambda/README.txt` | CDK のテンプレートのテスト（10件）と、その合成で使う荷物の代わり |
| `infra/README.md` | 構成の図、最初の準備、GitHub の変数、ブランチ保護、配る流れ、戻し方、鍵の入れ替えと QR の作り直し、手元の PC に戻す方法 |
| `server/lambda.js` | Lambda の入口。起動時に SSM から鍵を読んで確かめ、AWS の置き場でアプリを作り、`@codegenie/serverless-express`（`binarySettings` で `image/*`）で包む。`/api/healthz` |
| `server/aws-store.js` | S3 と DynamoDB の置き場（番号と記録を1つのトランザクションで書く。強い整合で読む） |
| `scripts/build-lambda.js` | `.lambda-build/` に Lambda の荷物を作る（face-api と画面の JS・CSS は入れない。約 40MB） |
| `.github/workflows/test.yml` | pull request と `main` への push で、テスト、カバレッジ 80%、CDK のテスト。`workflow_call` で配る処理からも呼ばれる |
| `.github/workflows/deploy-aws.yml` | `main` への push と手での実行。テスト → OIDC → 荷物 → 部品 → スタック → 無効化 → スモークテスト（10秒おき最大 30回） |
| `test/helpers/aws-mocks.js` | S3、DynamoDB、SSM のメモリの上の差し替え |
| `test/lambda.test.js`、`test/aws-store.test.js` | Lambda の入口（7件）と AWS の置き場（9件）のテスト |

## 直したファイル

| ファイル | 変えたところ |
|---|---|
| `server/app.js` | 置き場を引数で受ける。画像の上限 4MB、JSON 5.8MB。`publicBaseUrl`。写真に `Cache-Control: private, no-store`。`healthCheck` があれば `/api/healthz` |
| `server/store.js` | `list`、`get` を非同期に。`filePathOf` を `readImage` に置きかえ |
| `test/app.test.js`、`test/store.test.js` | 上の変更に合わせ、テストを足した（アプリ +7件、手元の置き場 +3件） |
| `package.json`、`package-lock.json` | 依存に `@aws-sdk/client-s3`、`@aws-sdk/client-dynamodb`、`@aws-sdk/lib-dynamodb`、`@aws-sdk/client-ssm`、`@codegenie/serverless-express`。`scripts` に `test:coverage`（`npm test` は変えていない） |
| `.gitignore` | 「# アプリ」の行に `infra/cdk.out/` と `.lambda-build/`（計画の Step 1 のとおり。AI-DLC の区画は変えていない） |

変えていないもの：`.github/workflows/pages-mock.yml`、`public/js/team.js`、リポジトリの `README.md`、`.env.example`、`.gitattributes`、`data/.gitignore`。`npm run build:mock` も今までどおり動くことを確かめました。

## 大事な決めごと

- **配る用のロールの権限（Infrastructure Design のレビューの R-01）**：アプリのスタックが、既存のロール `happiness-photo-github-deploy` に、部品の S3 の読み書きとこの配信の無効化だけを ARN で許すポリシーを付ける。タグの条件は使わない。ロール自身（準備のスタック）は `cdk-hnb659fds-*` を借りることとスタックの出力の読み取りだけ。
- **Lambda の S3 の権限（R-02）**：`photos/*` の `GetObject`、`PutObject`、`DeleteObject` だけ。予算の宛先は SSM の `/happiness-photo/budget-email` を配るときに参照する（GitHub の変数は `AWS_ACCOUNT_ID`、`AWS_DEPLOY_ROLE_ARN`、`HOSTED_ZONE_ID` の3つ）。
- **スモークテスト（R-03）**：10秒おきに最大 30回やり直す。
- **番号の数え上げ**：数え上げの項目は、初回は「まだないこと」、2回目からは「今も `n` であること」を条件に書く。`ConditionalCheckFailed` と `TransactionConflict` のときにやり直す（最大 5回）。表に書く項目は計画のもの（`pk`、`sk`、`n`、`team`、`score`、`file`、`createdAt`）だけ。
- **Lambda の起動**：起動の処理を1回にまとめ、失敗したら鍵の値を出さずにログに書いて 500 を返し、次の呼び出しで起動し直す。
- **CDK の設定**：`cdk.json` で CDK のツールの利用データ送信とお知らせを止めた（この作業の環境では送り先につながらず、要らないため）。スタックをまたぐ参照の強さを `"strong"` に決めた。

## 画面の動きの確認（Step 17）

`public/js/team.js` の 144〜153行目と 166〜169行目は、`res.ok` でない返事（400、413、429、5xx）をすべて同じに扱い、「おくれなかったよ。「もう一度 おくる」を おしてね。」ともう一度送るボタンを出します。Lambda の手前で断られた 413 でも、撮影ページは止まりません（NFR2.2、NFR3.11）。

なお、performance-design.md は「400 のときは撮影ページに『画像が大きすぎます（4MB まで）』が出る」と書いていますが、`team.js` は理由の文をコンソールに書くだけで、画面はどの失敗でも同じ表示です。`team.js` は計画どおり変えていません（ふつうの写真は 1MB 未満で、上限に届くことはまずないため）。

## テストの結果

| コマンド | 結果 |
|---|---|
| 変更前の `npm test` | 16件すべて成功、`server/` の行カバレッジ 93.36% |
| `node --test test/lambda.test.js test/aws-store.test.js test/app.test.js test/store.test.js` | 35件すべて成功（AWS の置き場のテストは 8回くり返して 8回とも成功） |
| `npm test` | 42件すべて成功 |
| `npm ci --prefix infra` のあと `node --test infra/test/stacks.test.js` | 10件すべて成功 |
| カバレッジ（`--test-coverage-lines=80`） | 終了コード 0。`server/` 全体 95.73%（`app.js` 96.98%、`aws-store.js` 98.83%、`lambda.js` 93.07%、`store.js` 89.47%）、分岐 88.18% |
| `cdk synth`（テスト用の値） | 成功 |
| `node scripts/build-lambda.js` | 成功（約 40MB、face-api なし、荷物の中の `server/lambda.js` を読み込めた） |

## 書いたが、ここでは動かしていないもの

| もの | 理由 |
|---|---|
| `infra/bootstrap/setup.sh` と `github-oidc.yaml` の本番での実行 | AWS に入れないため。`bash -n` と、CDK の `CfnInclude` での読み込みのテストまで確かめた。Environment Provisioning で本人が CloudShell で実行する |
| `.github/workflows/test.yml`、`deploy-aws.yml` の GitHub での実行 | この PR では `main` に入っていないため。YAML の読み込みと、各 `run` の `bash -n` まで確かめた。`test.yml` は pull request で動くので、この PR に push すると動く |
| `cdk deploy` とスモークテスト | AWS に配るのは Deployment Execution（この段階では配らない） |
| CloudFormation の実行の管理ポリシーで権限が足りるか | 本物の AWS でしか分からない。最初の配る処理で AccessDenied が出ないかを見る |

## 計画からずれたところ

- SSM と DynamoDB の SDK は、計画では Step 15 で入れる予定だったが、Part A（Step 5）で入れた。最小の `/api/healthz` がこの2つを使うため。
- `@codegenie/serverless-express` は、npm の最新版の印の付いた 4.17.1 を入れた（計画の調べでは 5.0.0 が見えていたが、`latest` は 4.17.1）。
- CDK のテストは計画の 9件に、準備のテンプレート（OIDC の `sub` の条件など）の確かめを1件足して 10件。
- 1周目の `store.test.js` の最初のテストは、`filePathOf` がなくなったので、ファイルの場所を直接読む形にした。
- 実行の管理ポリシー `happiness-photo-cfn-exec` に、CDK の準備の S3 の読み取り、SSM の `cdk-bootstrap/*` と `cdk/exports/HappinessPhoto*` の読み取り、`logs:DescribeLogGroups` を足した（配るときに要るため）。
- IAM の説明の文（Description）は日本語が使えないので英語にした。
- `/api/healthz` が失敗したときの返事は、`{"ok":false}` ではなく、アプリのいつもの 500 の JSON。
- `main` に push すると、テストは2回動く（`test.yml` の push と、`deploy-aws.yml` からの呼び出し）。

## Part C — 最初の配布の前の直し（Step 20〜24）

Code Generation のレビュー（`reviews/review-01.md`）の R-01、R-02、R-06 を、最初の準備と最初の配布の前に直しました。上の「大事な決めごと」のうち、予算の宛先の参照の仕方と `cdk-hnb659fds-*` の記述は、ここに書いた形に置きかわります。

### 直したファイル

| ファイル | 変えたところ |
|---|---|
| `infra/lib/app-stack.js` | 予算の宛先を `ssm.StringParameter.valueForStringParameter`（CloudFormation の SSM の型のパラメータ）で読むのをやめ、引数 `budgetEmail` で受ける（R-01） |
| `infra/lib/build.js` | `budgetEmail` を受けてアプリのスタックに渡す。ない・メールアドレスの形でないときは、分かる言葉で合成を止める |
| `infra/bin/app.js` | 文脈の値 `budgetEmail` を読む。ないときは `-c budgetEmail=<アドレス>` を案内して止まる |
| `infra/config.js` | `cdkQualifier: 'hpphoto'`、`cdkToolkitStackName: 'HappinessPhotoCDKToolkit'` を足した。`budgetEmailParam` は CDK ではなく配る処理が読むことを注に書いた |
| `infra/cdk.json` | 文脈の値 `@aws-cdk/core:bootstrapQualifier` を `hpphoto` に。`toolkitStackName` を `HappinessPhotoCDKToolkit` に（R-02） |
| `infra/bootstrap/github-oidc.yaml` | 配る用のロールが借りるロールを `cdk-hpphoto-*` に。`/happiness-photo/budget-email` の1つだけの `ssm:GetParameter` を足した。実行の管理ポリシーの CDK の S3 を `cdk-hpphoto-assets-*`、SSM を `cdk-bootstrap/hpphoto/*` に。`hnb659fds` はファイルに残っていない |
| `infra/bootstrap/setup.sh` | `cdk bootstrap` に `--qualifier hpphoto --toolkit-stack-name HappinessPhotoCDKToolkit`。CDK の版を `aws-cdk@2.1151.0` に固定（`infra/node_modules/aws-cdk/package.json` の版と同じ。R-06） |
| `.github/workflows/deploy-aws.yml` | AWS に入ったあと「予算アラートの宛先を読む」：`aws ssm get-parameter --name /happiness-photo/budget-email` で読み、`::add-mask::` でログに出さないようにしてから `GITHUB_ENV` に入れる。読めない・空のときは setup.sh を案内して止まる。2つの `cdk deploy` に `-c budgetEmail="$BUDGET_EMAIL"` |
| `.github/workflows/test.yml` | 合成に `-c budgetEmail=budget@example.com` |
| `infra/test/stacks.test.js` | 合成にテスト用の宛先を渡す。予算のテストから「宛先は SSM の型のパラメータ」の確かめを外し、3件を足した（13件） |
| `infra/README.md` | 「CDK の準備は専用の識別子で」「予算アラートの宛先の流れ」を足した。スタックの表に `HappinessPhotoCDKToolkit`、配る流れと手元の合成のコマンドに `budgetEmail` |

### 足したテスト（3件）

- 予算の宛先が文脈の値から入る（2つの知らせの宛先が `budget@example.com`。SSM の型のパラメータがない。テンプレートの中のメールアドレスは渡したものだけ）
- 宛先がない（`undefined`、空）とき、メールアドレスの形でないときに、合成が分かる言葉で止まる
- 合成した3つのスタックの `BootstrapVersion` が `/cdk-bootstrap/hpphoto/version` で `hnb659fds` が残っていない。準備のテンプレートの配る用のロールは `cdk-hpphoto-*` だけを借り、SSM は `/happiness-photo/budget-email` だけを読む。実行の管理ポリシーも `hpphoto` だけ

既存のテスト「準備のテンプレートの配る用のロール」は、ロールの権限の一覧に `ssm:GetParameter` を足した形に合わせました。

### テストの結果（Part C）

| コマンド | 結果 |
|---|---|
| 直す前の `node --test infra/test/stacks.test.js` | 10件すべて成功 |
| `node --test infra/test/stacks.test.js` | 13件すべて成功 |
| `bash -n infra/bootstrap/setup.sh` | 成功 |
| `infra/` で `npx cdk synth --quiet -c account=123456789012 -c hostedZoneId=Z0123456789TESTZONE -c budgetEmail=budget@example.com -c lambdaBuildDir=test/fixtures/lambda` | 成功。`cdk.out` に `hnb659fds` はなく、版の SSM は `/cdk-bootstrap/hpphoto/version` |
| 同じ合成から `-c budgetEmail` を外す | 「文脈の値 budgetEmail（予算アラートの宛先）がありません」で止まる |
| `npm test` | 42件すべて成功 |
| カバレッジ（`--test-coverage-lines=80`） | 終了コード 0。`server/` 全体 95.73%（`app.js` 96.98%、`aws-store.js` 98.83%、`lambda.js` 93.07%、`store.js` 89.47%）。`server/` は変えていないので Part B と同じ |

`traceability.json` は変えていません（同じ要件 NFR6.4、NFR1.3、NFR4.8 を直しただけで、新しい要件はないため）。

### 計画からずれたところ（Part C）

- `infra/cdk.json` に、計画の識別子に加えて `toolkitStackName` を入れた。`cdk deploy` などのコマンドが、準備のスタックを `CDKToolkit` ではなく `HappinessPhotoCDKToolkit` として探すため。
- 合成を止める確かめは、`bin/app.js`（文脈の値がない）と `build.js`（ない・形が違う）の2か所に置いた。テストは `build.js` のほうを確かめる。
- 実行の管理ポリシーの SSM の読み取りに残っている `parameter/happiness-photo/*` は、計画にないので変えていない。CloudFormation が予算の宛先を読むことはもうないため、あとで狭められる（イベントの鍵も読める範囲に入っている）。
