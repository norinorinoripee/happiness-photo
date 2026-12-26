# 動作の状態の報告 — 写真のひとこと（Bedrock）

| 部品 | 状態 | 根拠 |
|---|---|---|
| サイトと API（CloudFront、API Gateway、Lambda、DynamoDB） | 動いている | `/api/healthz` が 200（DynamoDB の読み取りも含む） |
| 画面の部品（S3） | 動いている | `team.js` が 200 |
| Bedrock（Nova 2 Lite） | 動いている | 本人のスマホで、ひとことが出た。Lambda の権限とモデルの設定が正しい |
| 写真の保存（S3） | 動いている | ひとことは、保存した写真を読み出して作るため |

- 判定：本番で使える。戻す必要はない。
- 前の版（戻すとき）：`8c4a19c`。ひとことだけを止めるときは、`infra/config.js` の `commentModelId` を空文字にして配る。
