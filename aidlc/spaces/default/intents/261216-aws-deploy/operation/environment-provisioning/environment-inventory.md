# 環境の一覧（Environment Inventory）— AWS へのデプロイ

出典：`construction/infrastructure-design/infrastructure-specification.md`（設計）、`operation/deployment-pipeline/cd-config.md`（配る仕組み）、`infra/`（構成のコード）、「AWS に配る」の実行 51600708365（2026-12-24）、この段階の質問ファイル。

この記録は公開されます。AWS アカウント番号、イベントの鍵、予算アラートの宛先は書きません。

## 環境

| 環境 | 場所 | URL | 状態 |
|---|---|---|---|
| 本番（`prod`）だけ | 東京 `ap-northeast-1`。証明書だけ `us-east-1` | `https://photo.ntalab.foo` | 動いている（スモークテスト 200/200） |

開発用とステージングは作りません（team.md の Deployment）。VPC、サブネット、セキュリティグループ、アカウントをまたぐ接続は使いません。

## スタック

| スタック | リージョン | 作った人・方法 | 中身 |
|---|---|---|---|
| `HappinessPhotoGitHubOidc` | 東京 | 本人が CloudShell で `setup.sh` を実行。そのあと信頼の条件だけを本人が `update-stack` で直した | GitHub の OIDC、配る用のロール、CloudFormation の実行の方針 |
| `HappinessPhotoCDKToolkit`（識別子 `hpphoto`） | 東京と `us-east-1` | 本人が `setup.sh` で | CDK の準備。ほかの CDK アプリの準備とは別 |
| `HappinessPhotoCert` | `us-east-1` | GitHub Actions | `photo.ntalab.foo` の証明書 |
| `HappinessPhotoData` | 東京 | GitHub Actions | 写真の S3、記録の DynamoDB の表（どちらもスタックを消しても残る） |
| `HappinessPhotoApp` | 東京 | GitHub Actions | CloudFront、API Gateway、Lambda、部品の S3、ロググループ（30日）、Route 53 の A/AAAA、予算アラート（月 3 ドル） |

資源の正確な名前は、CloudFormation の各スタックの「出力」と「リソース」で見られます。

## 秘密の値と設定の置き場（棚卸し）

| 名前 | 置き場 | 読むもの | 状態 |
|---|---|---|---|
| `/happiness-photo/event-key` | SSM（`SecureString`） | Lambda だけ | ある。Lambda が起動時に読めている |
| `/happiness-photo/budget-email` | SSM（文字列） | 配る用のロール | ある。配る処理が読めている |
| `AWS_ACCOUNT_ID` | GitHub の Secrets | 「AWS に配る」 | ある。ログでは `***` になる |
| `HOSTED_ZONE_ID` | GitHub の Variables | 「AWS に配る」 | ある |
| `AWS_ACCOUNT_ID`、`AWS_DEPLOY_ROLE_ARN`（古い変数） | GitHub の Variables | なし | 本人が消した（2026-12-24） |

長く使える AWS のアクセスキーは、GitHub にもリポジトリにも置いていません。

## 配った記録

| 実行 | コミット | 結果 |
|---|---|---|
| 51595288782 の1回目 | `194a9bf` | 失敗。OIDC の信頼の条件が、リポジトリの新しい持ち主と名前の形に合っていなかった |
| 51595288782 の2回目 | `194a9bf` | 成功。最初の配布。スモークテスト 200/200 |
| 51600708365 | `9f9a9b8` | 成功。スタックは3つとも変更なし。スモークテスト 200/200 |

51595288782 のログは、アカウント番号が出ていたため 2026-12-24 に消しました。

## 設計から変わったところ

| 設計 | 実際 | 理由 |
|---|---|---|
| 持ち主は `nrhk-ist` | `norinorinoripee` | 本人がリポジトリを移した |
| OIDC の `sub` は名前だけ | 持ち主とリポジトリの ID が入る形 | GitHub が名乗る形が変わった |
| CDK の準備は共通の `hnb659fds` | 専用の `hpphoto` | ほかの CDK アプリに触れないため（R-02） |
| 予算の宛先は GitHub の変数 | SSM | Code Generation で決めた（R-01） |
| アカウント番号とロールの ARN は GitHub の変数 | 番号は Secrets。ARN は番号から組み立てる | 公開のログに番号を出さないため |

## 片づけ方

イベントのあとに片づけるときは、`HappinessPhotoApp`、`HappinessPhotoData`、`HappinessPhotoCert`、`HappinessPhotoCDKToolkit`、`HappinessPhotoGitHubOidc` の順に消します。写真の S3、部品の S3、DynamoDB の表は残るので、要らなければ中身を確かめてから手で消します。SSM の2つも手で消します。
