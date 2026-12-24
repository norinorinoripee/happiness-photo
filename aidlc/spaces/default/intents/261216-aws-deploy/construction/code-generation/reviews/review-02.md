## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-21T23:50:21Z
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Major | infra/bootstrap/github-oidc.yaml > DeployRole の happiness-photo-deploy-base と infra/lib/app-stack.js > budgetEmail（valueForStringParameter） | 予算の宛先は CloudFormation の SSM パラメータ型（`AWS::SSM::Parameter::Value<String>`）で `/happiness-photo/budget-email` を参照している。この型は、変更セットを作る呼び出し側（cdk の deploy ロール経由）の権限で解決されると考えられる。しかし配る用のロールの権限は `cdk-hnb659fds-*` を借りることと DescribeStacks だけで、cdk の deploy ロールにも SSM の読み取りはブートストラップのバージョン用のパラメータしかない。ssm:GetParameter を持つのは cfn-exec ポリシー（SsmRead）だけなので、初回のデプロイで「パラメータを取得できない」で止まるおそれがある。テストは合成だけで、この解決は AWS 上でしか確かめられない。 | 初回の本番デプロイで失敗する前提で手当てする。配る用のロールに `/happiness-photo/budget-email` 1つだけの ssm:GetParameter を足すか、cdk の deploy ロールで解決できることを確かめた根拠を infra/README.md に残す。 | Resolved (reviewer) |
| R-02 | Major | infra/bootstrap/setup.sh > 手順3（npx aws-cdk bootstrap --cloudformation-execution-policies） | cdk bootstrap は既定の識別子 `hnb659fds` で、アカウントとリージョンに共通の CDKToolkit スタックを上書きする。すでに別の CDK アプリを置いているアカウントで実行すると、実行ロールの権限が `happiness-photo-cfn-exec`（このアプリのサービスだけ）に置き換わり、他のアプリの次のデプロイが権限不足で失敗する。実行前の確認も警告もない。同じ理由で、配る用のロールの `cdk-hnb659fds-*` も他のアプリ向けのロールまで借りられる範囲になっている。 | 手順3の前に CDKToolkit スタックがすでにあるか確かめ、あれば現在の実行ポリシーを表示して続けるかを聞く（または専用の識別子 `--qualifier` を使う）。README に、検証用アカウントを専用にする前提を明記する。 | Resolved (reviewer) |
| R-03 | Minor | infra/bootstrap/github-oidc.yaml > CfnExecPolicy の IamAppRoles | HappinessPhoto* のロールに、管理ポリシーを含む任意のポリシーを付けられ、権限境界もない。main にマージされたテンプレートからだけ使われるので実害は小さいが、実行ポリシー自体が昇格の経路になる。 | 権限境界を付けるか、AttachRolePolicy を AWS 管理の AWSLambdaBasicExecutionRole などに限る。しないなら、一人運用で許容するリスクとして記録する。 | Accepted risk |
| R-04 | Minor | .github/workflows/deploy-aws.yml > 部品の S3 がもうあるか確かめる | 初回のスタック作成が失敗して ROLLBACK_COMPLETE で残ると、Outputs がないので「初回」と判定され、cdk deploy がその状態のスタックを更新できずに止まる。 | README の「戻し方」に、ROLLBACK_COMPLETE のスタックを削除してから配り直す手順を足す。 | Accepted risk |
| R-05 | Minor | .github/workflows/test.yml と deploy-aws.yml | main への push で test.yml が単独で動き、deploy-aws.yml からも呼ばれるので、同じテストが2回動く。 | test.yml の push: main を外すか、重複を許容すると README に書く。 | Resolved (reviewer) |
| R-06 | Minor | infra/bootstrap/setup.sh > 手順3 | `npx -y aws-cdk@2` はバージョンを固定しておらず、CloudShell で実行するたびに最新を取る。リポジトリの infra/package.json の CLI と食い違うことがある。 | infra/package.json と同じバージョンに固定する。 | Resolved (reviewer) |
| R-07 | Minor | infra/bootstrap/github-oidc.yaml > CfnExecPolicy の SsmRead | 予算の宛先を配る処理が読んで渡すようになったので、CloudFormation の実行ロールが `/happiness-photo/*` を読む理由が薄れた。この範囲には SecureString のイベントの鍵 `/happiness-photo/event-key` も入る。Lambda は実行時に自分のロールで鍵を読むので、配るときに実行ロールが読む必要はない。 | `parameter/happiness-photo/*` を外すか、必要な理由（`cdk/exports` などの利用）を README に残す。ブロックしない（許容してよい）。 | New |

> R-01 Reviewer note: 予算の宛先は SSM 型のパラメータをやめ、配る処理が読んで `-c budgetEmail` で渡す形になった（`infra/lib/app-stack.js`、`infra/lib/build.js`、`infra/bin/app.js`）。`deploy-aws.yml` の「予算アラートの宛先を読む」は、読めない・空の場合に `::error::` で止まり、`::add-mask::` のあとに `GITHUB_ENV` へ入れ、初回と通常の両方の `cdk deploy` に `-c budgetEmail="$BUDGET_EMAIL"` を渡している。`DeployRole` の `ReadBudgetEmail` は `ssm:GetParameter` を `parameter/happiness-photo/budget-email` の 1 つだけに限っている。テスト 13 が、準備のテンプレート全体の SSM 系の許可がこの 1 文だけであることを確かめている。

> R-01 Earlier decision: Accepted risk

> R-02 Reviewer note: 識別子 `hpphoto` が全部そろっている。`cdk.json` の `@aws-cdk/core:bootstrapQualifier` と `toolkitStackName`、`setup.sh` の `--qualifier hpphoto` と `--toolkit-stack-name HappinessPhotoCDKToolkit`、`DeployRole` の `sts:AssumeRole` の `role/cdk-hpphoto-*`、`CfnExecPolicy` の `cdk-hpphoto-assets-<アカウント>-*` と `parameter/cdk-bootstrap/hpphoto/*` が同じ値を指す。合成したテンプレートの `BootstrapVersion` の既定値が `/cdk-bootstrap/hpphoto/version` であることをテストで確認している。リポジトリ内に `hnb659fds` が残るのは、「使わない」と書いた説明とそれを否定するテストだけ。

> R-02 Earlier decision: Accepted risk

> R-05 Reviewer note: `test.yml` は `pull_request` と `workflow_call` だけで動き、`push: main` を外した。main では `deploy-aws.yml` が `uses: ./.github/workflows/test.yml` で 1 回だけ呼ぶので、同じテストが 2 回動くことはない。

> R-05 Earlier decision: Accepted risk

> R-06 Reviewer note: `setup.sh` は `CDK_VERSION="2.1151.0"` で `npx -y "aws-cdk@${CDK_VERSION}"` に固定した。`infra/package-lock.json` の `node_modules/aws-cdk` も 2.1151.0 で同じ版。

> R-06 Earlier decision: Accepted risk

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| `node --test infra/test/stacks.test.js` | 13 件すべて pass、fail 0 | R-01、R-02、NFR4.8 のテスト（13 番）を含めて通っている。 |
| `bash -n infra/bootstrap/setup.sh` | rc=0 | 構文の問題はない。 |
| `npm test` | 42 件 pass、fail 0 | 既存のテストは緑のまま。 |
| `node --test --experimental-test-coverage --test-coverage-include='server/**' --test-coverage-lines=80 "test/**/*.test.js"` | 42 件 pass、`server/` の行カバレッジ all files 95.73%（`app.js` 96.98、`aws-store.js` 98.83、`lambda.js` 93.07、`store.js` 89.47） | 80% の下限を超えている。 |

### Summary

R-01、R-02、R-05、R-06 は、コードとテストの両方で最後までつながっている。識別子 `hpphoto` は `cdk.json`、`setup.sh`、配る用のロールの信頼と権限、実行の管理ポリシー、`BootstrapVersion` の SSM のパスで同じ値になっている。予算の宛先はマスクしたうえで両方の `cdk deploy` に渡され、ログには出ない。ワークフローに退行は見つからなかった。残るのは Minor 1 件で、ブロックしない。
