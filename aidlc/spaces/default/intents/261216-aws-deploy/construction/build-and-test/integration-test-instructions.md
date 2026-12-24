# 結合テストの手順（Integration Test Instructions）— AWS へのデプロイ

テスト方針は Standard です。単体テストは Code Generation の `unit-test-instructions.md` にあります。ここでは、部品と部品の境目を確かめるテストと、本番の AWS でしか確かめられない境目をまとめます。

## 手元で動く結合テスト（AWS につながない）

| 境目 | テスト | 確かめること |
|---|---|---|
| Lambda の入口 → Express のアプリ → AWS の置き場 | `test/lambda.test.js` | HTTP API の形のイベントで撮影ページと API が動く。写真の取得が `isBase64Encoded: true` で返り、戻したバイトが元の JPEG と同じ。SSM が失敗しても鍵が出ない |
| AWS の置き場 → S3・DynamoDB（差し替え） | `test/aws-store.test.js` | 2つの置き場（別の Lambda のつもり）が同じ差し替えを共有して4枚を同時に送り、4枚とも残り、番号が重ならず、片方で書いたものがもう片方の一覧に出る（NFR3.6） |
| アプリ → 手元の置き場（`data/`） | `test/app.test.js`、`test/store.test.js` | 1周目の動き（`npm start`）が変わらない |
| CDK のスタック同士（証明書 → アプリ、データ → アプリ） | `infra/test/stacks.test.js` と `cdk synth` | スタックをまたぐ参照が合成できる。証明書が `us-east-1` にある |

動かし方（リポジトリの直下で）：

```bash
node --test test/lambda.test.js test/aws-store.test.js test/app.test.js test/store.test.js
```

```bash
node --test infra/test/stacks.test.js
```

## 本番の AWS でしか確かめられない境目（あとの段階が受け持つ）

| 境目 | 確かめ方 | 受け持つ段階 |
|---|---|---|
| GitHub Actions → OIDC → 配る用のロール → CDK の準備のロール | 最初の「AWS に配る」の実行が成功する | Environment Provisioning、Deployment Execution |
| CloudFront → API Gateway → Lambda → SSM・DynamoDB | `curl -fsS https://photo.ntalab.foo/api/healthz` が `{"ok":true}` | Deployment Execution（`deploy-aws.yml` のスモークテスト） |
| CloudFront → 部品の S3 | `curl -fsSI https://photo.ntalab.foo/static/js/team.js` が 200 | Deployment Execution |
| スマホのブラウザ → 撮影 → 中央端末 | 本番の URL で4台のスマホと中央端末で30分テスト（12月28日まで） | Deployment Execution（30分テスト） |
| 予算の宛先（SSM）→ AWS Budgets | 最初の配布で `HappinessPhotoApp` が作れる（`deploy-aws.yml` が SSM から宛先を読んで CDK に渡す。Code Generation の R-01 の直し） | Environment Provisioning、Deployment Execution |

## テストのデータ

- 手元のテストは、1周目と同じ最小の JPEG とテスト専用の鍵を使う。本物の鍵は使わない。
- 本番の30分テストの写真は、本番の S3 に残る（イベントのあとも残す方針。要件 FR6.1）。テスト用の写真を消したいときは、AWS のコンソールで本人が消す（要件 A5）。
