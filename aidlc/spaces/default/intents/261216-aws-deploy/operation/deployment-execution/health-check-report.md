# 動いているかの報告（Health Check Report）

出典：`operation/deployment-pipeline/cd-config.md`、`deployment-strategy.md`、`operation/environment-provisioning/environment-inventory.md`、`construction/build-and-test/test-results.md`、`construction/nfr-design/observability-design.md`。

## 部品ごとの状態（2026-12-25）

| 部品 | 状態 | 根拠 |
|---|---|---|
| Route 53、証明書、CloudFront | 動いている | スモークテスト |
| API Gateway、Lambda、SSM の鍵の読み取り | 動いている | `/api/healthz` が 200 |
| 部品の S3 | 動いている | `/static/js/team.js` が 200 |
| DynamoDB（読み書き） | 動いている | `/api/healthz` と、本人が送った1枚 |
| 写真の S3（読み書き） | 動いている | 本人が送った1枚が、中央端末に出た |
| 予算アラート | 作られている | スタックの配布が成功。メールが届くことは確かめていない（月 3 ドルの 80% に近づくまで届かない） |

## おかしいときに見る場所

エラーの知らせや監視の画面は作らない方針です（NFR6.3）。おかしいと思ったときは、次を見ます。

1. `https://photo.ntalab.foo/api/healthz` を開く。`{"ok":true}` なら、入口から記録の読み取りまで動いている。
2. Lambda のエラーを見る（CloudShell か、認証済みの手元の `aws`）。

   ```bash
   FN=$(aws cloudformation describe-stacks --region ap-northeast-1 --stack-name HappinessPhotoApp --query "Stacks[0].Outputs[?OutputKey=='FunctionName'].OutputValue" --output text)
   LG=$(aws lambda get-function-configuration --region ap-northeast-1 --function-name "$FN" --query LoggingConfig.LogGroup --output text)
   aws logs tail "$LG" --region ap-northeast-1 --since 1h
   ```

   このコマンドは、AWS ではまだ動かしていません。結果には AWS アカウント番号が入ることがあるので、公開の場所に貼らないでください。
3. 直らないときは `operation/deployment-pipeline/rollback-runbook.md` で戻す。

当日の連絡先は本人です。30分テストで数えるもの（Lambda のエラー、API Gateway の 4xx と 5xx、「おくれなかったよ」の回数）は、observability-design.md にあります。
