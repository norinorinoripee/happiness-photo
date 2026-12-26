# 動作の状態の報告 — 遊び方の説明ページ

| 部品 | 状態 | 根拠 |
|---|---|---|
| サイトと API（CloudFront、API Gateway、Lambda、DynamoDB） | 動いている | `/api/healthz` が 200（DynamoDB の読み取りも含む） |
| 画面の部品（S3） | 動いている | `team.js` が 200 |
| 説明ページ `/asobikata` | 動いている | 本人がスマホで見て「よい」 |

- 判定：本番で使える。戻す必要はない。
- 前の版（戻すとき）：`f547c9b`
