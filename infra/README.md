# 幸せ度フォトの AWS の構成

幸せ度フォトを、本番の AWS（東京リージョン）で `https://photo.ntalab.foo` として動かすための構成です。
構成は AWS CDK（JavaScript）で書き、GitHub Actions が `main` へのマージのたびに自動で配ります。

- 環境は本番の1つだけです。`main` にマージすることが、そのまま「本番に出す」という判断になります。
- AWS の鍵や秘密の値は、リポジトリにも GitHub にも置きません。GitHub Actions は OIDC で一時的にロールを借ります。
- 手元の PC での `npm start`（1周目のやり方）は、今までどおり使えます。

## 構成の図

```mermaid
flowchart LR
  phone["撮影のスマホ / 中央端末 / QR ページ / 管理の画面"] -->|HTTPS| cf["CloudFront（photo.ntalab.foo）"]
  dns["Route 53（ntalab.foo）"] --> cf
  cf -->|"/static/* /vendor/*"| assets["S3：画面の部品と face-api のモデル（非公開）"]
  cf -->|"それ以外（/kanri /e/* /api/*）キャッシュしない"| api["API Gateway HTTP API（1秒 20 件まで）"]
  api --> fn["Lambda：アプリ（Express）"]
  fn --> photos["S3：写真（非公開、バージョニング）"]
  fn --> table["DynamoDB：記録と番号"]
  fn --> ssm["SSM：管理の鍵"]
  gha["GitHub Actions（OIDC）"] -->|配る| fn
  gha -->|部品を書く| assets
```

図の文字の説明：スマホなどは `photo.ntalab.foo` の CloudFront に HTTPS でつなぎます。CloudFront は `/static/*` と `/vendor/*` を部品の S3 から、それ以外を API Gateway 経由で Lambda から返します。Lambda は写真を S3 に、記録と番号を DynamoDB に置き、鍵を SSM から読みます。

| スタック | リージョン | 中身 |
|---|---|---|
| `HappinessPhotoCert` | `us-east-1` | CloudFront の証明書（ACM、DNS で確認） |
| `HappinessPhotoData` | 東京 | 写真の S3、DynamoDB の表（消しても残る `RETAIN`、表は削除保護あり） |
| `HappinessPhotoApp` | 東京 | 部品の S3、Lambda、HTTP API、CloudFront、Route 53 のレコード、予算（月 3 ドル） |
| `HappinessPhotoGitHubOidc` | 東京 | GitHub の OIDC と配る用のロール（最初の準備で人が一度だけ配る） |
| `HappinessPhotoCDKToolkit` | 東京、`us-east-1` | CDK の準備（`cdk bootstrap`、識別子 `hpphoto`。最初の準備で作る） |

ファイルの置き場所：

| ファイル | 役目 |
|---|---|
| `infra/config.js` | ドメイン、リージョン、名前など、決まった値を1か所に |
| `infra/bin/app.js`、`infra/lib/*.js` | CDK のスタック |
| `infra/bootstrap/setup.sh`、`github-oidc.yaml` | 最初の準備 |
| `infra/test/stacks.test.js` | CDK のテンプレートのテスト |
| `server/lambda.js`、`server/aws-store.js` | Lambda の入口と、S3・DynamoDB の置き場 |
| `scripts/build-lambda.js` | Lambda の荷物（`.lambda-build/`）を作る |
| `.github/workflows/test.yml`、`deploy-aws.yml` | テストと、AWS に配るワークフロー |

## 最初の準備（一度だけ）

1. AWS のコンソールに入り、右上のリージョンを「東京」にして、CloudShell を開きます。
2. 次の1行を貼って実行します。

   ```bash
   curl -fsSL https://raw.githubusercontent.com/norinorinoripee/happiness-photo/main/infra/bootstrap/setup.sh | bash
   ```

   まだ `main` に `infra/bootstrap/` が入っていないときは、ブランチのものを使います（`<ブランチ>` を置きかえる）。

   ```bash
   curl -fsSL https://raw.githubusercontent.com/norinorinoripee/happiness-photo/<ブランチ>/infra/bootstrap/setup.sh | REF=<ブランチ> bash
   ```

3. 途中で、予算アラート（月 3 ドル）を受け取るメールアドレスを聞かれるので、入れます。
   AWS からの確認のメールは来ません（予算を超えそうなときにだけ届きます）。

`setup.sh` がすること：

1. Route 53 に `ntalab.foo` のホストゾーンがあり、`photo.ntalab.foo` のレコードがまだないことを確かめます。
2. GitHub の OIDC と、配る用のロール `happiness-photo-github-deploy` を作ります（`main` への push からだけ借りられます）。
3. `cdk bootstrap` を東京と `us-east-1` で実行します。CloudFormation の実行の権限は、管理者ではなく、このアプリが使うサービスに限った `happiness-photo-cfn-exec` にします。このアプリ専用の識別子 `hpphoto` とスタック `HappinessPhotoCDKToolkit` で作ります（下の「CDK の準備は専用の識別子で」）。使う CDK の版は `infra/package.json` と同じ `2.1151.0` に固定しています。
4. 管理の鍵がまだなければ、乱数で作って SSM の `/happiness-photo/event-key` に暗号化して保存します（画面には出しません）。
5. 予算アラートの宛先を SSM の `/happiness-photo/budget-email` に保存します。
6. GitHub に入れる値を表示します。

何度実行しても同じ結果になります（すでにあるものは作りません。鍵も変えません）。

### CDK の準備は専用の識別子で

CDK の準備（`cdk bootstrap`）は、ふつうはアカウントに1つの `CDKToolkit`（識別子 `hnb659fds`）を作り、ほかの CDK アプリと共有します。
このアプリは、それを上書きしないように、専用の識別子 `hpphoto` とスタック `HappinessPhotoCDKToolkit` で準備します。

- 識別子は `infra/cdk.json` の `@aws-cdk/core:bootstrapQualifier`、スタック名は同じファイルの `toolkitStackName` にあります（`infra/config.js` にも同じ値）。
- CDK が使うロールと S3 は `cdk-hpphoto-*`、版の SSM は `/cdk-bootstrap/hpphoto/version` になります。
- 配る用のロール `happiness-photo-github-deploy` が借りられるのは `cdk-hpphoto-*` のロールだけです。アカウントに `CDKToolkit` があっても、触れません。

### 予算アラートの宛先の流れ

宛先のメールアドレスはリポジトリにも GitHub にも書きません。

1. `setup.sh` が SSM の `/happiness-photo/budget-email`（標準の文字列）に入れます。
2. 「AWS に配る」が、配る用のロールで SSM から読みます（このロールが読めるのは、このパラメータ1つだけ）。値は `::add-mask::` でログに出しません。
3. `cdk deploy` に `-c budgetEmail=...` で渡し、AWS Budgets の宛先になります。

`budgetEmail` がないと、合成（`cdk synth`、`cdk deploy`）は分かる言葉で止まります。

## GitHub に入れる値（2つ）

リポジトリの Settings → Secrets and variables → Actions に入れます。値は `setup.sh` の最後に表示されます。

| 名前 | 置き場 | 中身 |
|---|---|---|
| `AWS_ACCOUNT_ID` | **Secrets** | AWS アカウントの番号（12桁の数字だけ。空白や改行を入れない） |
| `HOSTED_ZONE_ID` | Variables | Route 53 の `ntalab.foo` のホストゾーンの ID |

リポジトリも Actions のログも公開です。アカウントの番号を Variables に入れるとログにそのまま出るので、Secrets に入れます（ログでは `***` になります）。
配る用のロールの ARN にも番号が入っているので、値としては入れず、`deploy-aws.yml` が Secrets から組み立てます。
AWS のアクセスキーはどこにも作りません。

## リポジトリの持ち主や名前を変えたとき

配る用のロールは、GitHub が OIDC で名乗る名前（`持ち主@持ち主のID/リポジトリ@リポジトリのID`）が一致したときだけ借りられます。変えたままにすると「AWS に入る（OIDC）」で止まります。

1. `gh api repos/<持ち主>/<リポジトリ> --jq '"\(.owner.login)@\(.owner.id)/\(.name)@\(.id)"'` で新しい名前を調べます。
2. `infra/bootstrap/setup.sh`（`REPO`、`OIDC_REPO`）、`infra/bootstrap/github-oidc.yaml`、`infra/config.js` の名前を直します。
3. `setup.sh` をもう一度実行します。

## ブランチ保護

テストが通らない pull request をマージできないようにします。

1. リポジトリの Settings → Branches（または Rules → Rulesets）で、`main` の決まりを作ります。
2. 「Require a pull request before merging」をオンにします。
3. 「Require status checks to pass」をオンにし、必須のチェックに「テスト」を入れます（ワークフロー「テスト」のジョブ）。

## 配る流れ

`main` にマージすると、ワークフロー「AWS に配る」が動きます。1本ずつ動き、あとから来たものは前のものが終わるまで待ちます。

1. テスト（`npm test`、`server/` の行カバレッジ 80% 以上、CDK のテスト）。失敗したらここで止まり、AWS は何も変わりません。
2. OIDC で配る用のロールを借りて AWS に入り、予算アラートの宛先を SSM から読みます（ログには出しません）。
3. Lambda の荷物を作ります（`node scripts/build-lambda.js`）。
4. 部品（`public/js`、`public/css`、face-api の `dist` と `model`）を部品の S3 に書きます。上書きと追加だけで、古いファイルは消しません。
5. 3つのスタックを配ります（`cdk deploy`）。失敗したら CloudFormation が自動で前の状態に戻します。
6. CloudFront の `/static/*` のキャッシュを消します。
7. スモークテスト：`https://photo.ntalab.foo/api/healthz` が `{"ok":true}`、`https://photo.ntalab.foo/static/js/team.js` が 200 になるまで、10秒おきに最大 30回ためします。ログに配ったコミットのハッシュと結果が出ます。

初回だけは、部品の S3 がまだないので、5 のスタックを先に配ってから 4 の部品を書きます（ワークフローが自動で分けます）。
初回は、DNS と CloudFront の反映に数分かかることがあります。スモークテストが失敗したら、まず `dig photo.ntalab.foo` で名前が引けるかを確かめてください。

face-api のバージョンを上げたときは、`/vendor/*` のキャッシュ（7日）も消します。

```bash
aws cloudfront create-invalidation --distribution-id <配信の ID> --paths '/vendor/*'
```

配信の ID は、CloudFormation の `HappinessPhotoApp` スタックの出力 `DistributionId` にあります。

## 戻し方

| 状況 | 戻し方 |
|---|---|
| ふつう | 前のコミットに戻す pull request を作ってマージします（いつもの流れ。テストと配る処理が同じように動きます） |
| 急ぐとき | GitHub の Actions の画面で「AWS に配る」を選び、「Run workflow」で、ブランチは `main` のまま、`ref` に前のコミットのハッシュを入れて実行します |
| 12月28日〜1月2日 | `main` にマージしません。どうしても直すときは、上のどちらかのあとで、本番の URL で短いテストをします |

### セッションの管理がない版に戻すとき

戻すのは、撮影そのものができないときだけにします。前の版の間は、次のようになります。

- セッションの URL と QR は、すべて 404 になります。使えるのは `https://photo.ntalab.foo/e/<管理の鍵>/qr` の形の URL だけです（鍵は下の「管理の画面と QR ページの開き方」の 1 で表示します）。
- その URL で撮った写真は、「これまでのテスト」に入ります。「これまでのテスト」を閉じていても入ります。
- ほかのセッションの写真は見えなくなりますが、消えません。新しい版にすると、また見えます。

することは次のとおりです。

1. 前の版に戻したら、上の形の URL で QR ページを開き、QR を配り直します。
2. また新しい版にしたら、管理の鍵を入れ替えます（下の「鍵の入れ替え」）。セッションの QR は、前に配ったものがまた使えます。

## 写真のひとこと（Bedrock）

### モデルを決める・替える

今のモデルは Amazon の Nova 2 Lite です。はじめは Claude Haiku 5.5 にする予定でしたが、このアカウントではまだ使えませんでした（403「not available for this account」。2026年12月26日に確認）。

替えるときは、先に管理者が AWS のコンソールで確かめます。

1. 管理者の権限で AWS のコンソールに入り、右上のリージョンを「東京」にして、Amazon Bedrock を開きます。
2. プレイグラウンドで使いたいモデルを選びます。Anthropic のモデルでは、使いみちなどを聞かれたら入れます。
3. 短い文を1回送り、返事が来れば使えます。
4. `infra/config.js` の `commentModelId` を替えて、`main` にマージします。Haiku 5.5 なら `'jp.anthropic.claude-haiku-5-5'` です。空文字（`''`）にすると、ひとことが止まります。

「not available for this account」と出るときは AWS の側の制限なので、サポートの「アカウントと請求」から、使えるように頼みます。

### ひとことが出ないとき

Lambda のロググループ（名前に `HappinessPhotoApp-FnLogGroup` が入るもの）で「ひとこと:」の行を見ます。写真、ひとこと、お題の文はログに出ません。

| ログの行 | 意味 |
|---|---|
| `ひとこと: 写真 12 できました 3200ms 入力 2100 出力 90 トークン` | できている。時間と料金の目安になる |
| `… できませんでした … AccessDeniedException 403` | モデルがこのアカウントで使えないか、権限が足りない |
| `… できませんでした … TimeoutError` | 11秒で返事が来なかった |
| `… できませんでした … ThrottlingException 429` | Bedrock が混んでいるか、利用の上限をこえた |
| `… できませんでした … CommentError（理由）` | 返事が長すぎる、形が違う、AI が断ったなどで使わなかった |
| 行がない | `commentModelId` が空か、送ってから10分をすぎた写真 |

かかった時間と料金は、CloudShell で次を実行するとまとめて見られます（3日分。料金は Nova 2 Lite の東京の単価と、1ドル160円で計算）。

```bash
G=$(aws logs describe-log-groups --region ap-northeast-1 --log-group-name-prefix HappinessPhotoApp-FnLogGroup --query 'logGroups[0].logGroupName' --output text)
aws logs filter-log-events --region ap-northeast-1 --log-group-name "$G" --filter-pattern '"ひとこと"' --start-time $(date -d '3 days ago' +%s000) --query 'events[].[message]' --output text | grep -o 'ひとこと: .*' | awk '{print} /できました/{n++; t=$5; sub("ms","",t); if(t<=8000)f++; c+=($7*0.396+$9*3.311)/1000000*160} /できませんでした/{e++} END{printf "\nできた %d枚、失敗 %d枚、8秒以内 %d枚、1枚あたり %.3f円\n", n, e, f, (n ? c/n : 0)}'
```

## 30分テストのあとに数値を見る

監視の画面やエラーの知らせは作っていません。30分テストのあとに、AWS の画面で次を見ます（東京リージョン、テストした時間帯に絞る）。

| 見るもの | 場所 | 合格 |
|---|---|---|
| `Errors`、`Throttles` | CloudWatch →「すべてのメトリクス」→ Lambda → 関数名が `HappinessPhotoApp-Fn` で始まるもの。統計は「合計」 | どちらも 0 |
| `Duration` | 同じ場所。統計は「最大」 | 15秒未満 |
| `4xx`、`5xx` | CloudWatch →「すべてのメトリクス」→ ApiGateway。統計は「合計」 | どちらも 0（鍵の違う URL を開いたときと、閉じたセッションに写真を送ったときは `4xx` が増える） |
| 「おくれなかったよ」が出た回数 | テストをする人が数える | 0 |

0 でないものがあれば、Lambda のロググループ（名前に `HappinessPhotoApp-FnLogGroup` が入るもの）でエラーの行を見ます。

## 管理の画面と QR ページの開き方

1. CloudShell で管理の鍵を表示します（人に見せたり、どこかに貼ったりしないでください）。

   ```bash
   aws ssm get-parameter --region ap-northeast-1 --name /happiness-photo/event-key --with-decryption --query Parameter.Value --output text
   ```

2. 自分の端末で `https://photo.ntalab.foo/kanri` を開き、鍵を入れます。鍵はその端末に残るので、次からは入れずに開けます。
3. 使うセッションの「QR を開く」か「中央端末」を押します。中央端末のタブレットには管理の鍵を入れず、「中央端末」で開いたページの URL を送ります。

前に使っていた `/e/<管理の鍵>/qr` の形の URL は、開けません（404）。

## 鍵の入れ替え

鍵は、管理の鍵とセッションの鍵（URL に入っているもの）の2種類です。どちらを替えても、写真は残ります。

| 起きたこと | すること |
|---|---|
| セッションの管理を初めて本番に出した | 管理の鍵を1回入れ替える（**必ず**。前の鍵は、これまでの QR に載っているため） |
| 前の版に戻したあと、また新しい版にした | 管理の鍵を1回入れ替える（前の版の間は、管理の鍵が QR に載るため） |
| セッションの URL か QR が漏れた | 管理の画面で、そのセッションの「URL を作り直す」を押し、QR を配り直す。管理の鍵は替えなくてよい |
| 管理の鍵が漏れた | 管理の鍵を入れ替えたうえで、開いているセッション全部の「URL を作り直す」を押し、QR を配り直す |

「URL を作り直す」を押すと、前の URL で開いている画面は使えなくなり、まだ送れていない写真は送れません。

### 管理の鍵を入れ替える

セッションの URL と QR は、そのまま使えます。

1. CloudShell で新しい鍵を入れます（値は画面に出しません）。

   ```bash
   aws ssm put-parameter --region ap-northeast-1 --name /happiness-photo/event-key --type SecureString --overwrite --value "$(openssl rand -hex 16)"
   ```

2. 鍵は Lambda が起動したときに一度だけ読むので、CloudShell で Lambda の説明を書きかえて、起動し直させます。
   （「AWS に配る」を手で実行しても、同じコミットなら Lambda は変わらず、前の鍵のまま動き続けることがあります）

   ```bash
   aws lambda update-function-configuration --region ap-northeast-1 --function-name "$(aws cloudformation describe-stacks --region ap-northeast-1 --stack-name HappinessPhotoApp --query "Stacks[0].Outputs[?OutputKey=='FunctionName'].OutputValue | [0]" --output text)" --description "happiness-photo app (key rotated $(date +%F-%H%M))" --query LastModified
   ```

3. 上の「管理の画面と QR ページの開き方」で新しい鍵を表示し、管理の画面で入れ直します。

## 予算アラートの宛先を変える

```bash
aws ssm put-parameter --region ap-northeast-1 --name /happiness-photo/budget-email --type String --overwrite --value <新しいアドレス>
```

そのあとで「AWS に配る」を手で実行すると、予算の宛先が変わります。

## 手元の PC に戻す（当日までに AWS で合格できなかったとき）

1. 1周目のとおり、手元の PC で `EVENT_KEY=<鍵> npm start` を動かし、トンネルで外から開けるようにします（リポジトリの `README.md`）。
   鍵は AWS と同じ値を使ってかまいません（上の「管理の画面と QR ページの開き方」の 1 で表示します）。
2. AWS で作ったセッションは引き継がれず、URL も変わります。**新しいアドレスで `/kanri` を開いてセッションを作り、その QR を印刷し直します。**
3. AWS に送った写真は、写真の S3 と DynamoDB の表に残っています（手元の `data/` には入りません）。

## 手元で構成を確かめる

AWS には入らずに、テンプレートを作ってテストできます。

```bash
npm ci --prefix infra
node --test infra/test/stacks.test.js
cd infra && npx cdk synth --quiet -c account=123456789012 -c hostedZoneId=Z0123456789TESTZONE -c budgetEmail=budget@example.com -c lambdaBuildDir=test/fixtures/lambda
```

## 費用の目安（月）

Route 53 のホストゾーン（もともとかかっている 0.5 ドル）を除けば、ほとんど無料の枠に収まります。合計で約 0.5〜0.6 ドル（約 80〜100 円）の見込みです。
アカウント全体の請求が月 3 ドルの 80% を超えたとき、または月末の見込みが 3 ドルを超えたときに、メールが届きます。
