# 技術スタック

版は、2つの `package-lock.json` に固定されているものです。

## 言語と実行環境

| もの | 版 | 使う場所 |
|---|---|---|
| Node.js | 22 以上 | サーバー、テスト、ビルド、CDK。本番の Lambda は Node.js 22 |
| JavaScript（ES モジュール） | — | 全体。TypeScript は使わない |
| HTML、CSS | — | 画面。フレームワーク、バンドル、変換はなし |
| Bash | — | 最初の準備 |
| Python 3 | — | 応答の言語の確かめだけ |

## ライブラリ

| もの | 版 | 役目 |
|---|---|---|
| express | 4.22.3 | サーバー |
| @vladmandic/face-api | 1.7.15 | ブラウザの中での顔と表情の判定 |
| qrcode | 1.5.4 | QR コードの画像 |
| @codegenie/serverless-express | 4.17.1 | Express と Lambda のつなぎ |
| @aws-sdk/client-s3、client-dynamodb | 3.1194.0 | S3 と DynamoDB |
| @aws-sdk/client-ssm、lib-dynamodb | 3.1194.0 | SSM、DynamoDB の書類の形 |
| aws-cdk-lib | 2.279.0 | AWS の構成 |
| aws-cdk | 2.1151.0 | CDK のコマンド |
| constructs | 10.8.1 | CDK の土台 |

## ブラウザの機能

- 撮影は、`capture="environment"` を付けたファイル選択でカメラを開きます。
- 画像の縮小は Canvas で行います。
- 光る演出は CSS だけです（`box-shadow`、`filter`、グラデーション、`@keyframes`）。アニメーションのライブラリはありません。
- モックは IndexedDB を使います。

## 基盤と道具

- AWS のサービスと設定は [architecture.md](architecture.md) にあります。
- CI/CD は GitHub Actions、モックの公開先は GitHub Pages です。
- テストは Node.js 標準のテストランナーです。リンターとフォーマッタはありません。
