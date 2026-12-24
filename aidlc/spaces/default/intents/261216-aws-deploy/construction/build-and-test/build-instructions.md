# ビルドの手順（Build Instructions）— AWS へのデプロイ

出典：`construction/code-generation/code-generation-plan.md`、`unit-test-instructions.md`、`code-summary.md`、`construction/infrastructure-design/cicd-pipeline.md`。

## 用意するもの

- Node.js 22 以上、npm（CI は `actions/setup-node@v4` で Node.js 22）
- AWS への配布は GitHub Actions だけが行う（OIDC）。手元から `cdk deploy` はしない（project.md の Mandated）
- 環境変数・秘密の値：ビルドとテストには何もいらない（AWS につながない）。本番の鍵は SSM の `/happiness-photo/event-key`、予算の宛先は SSM の `/happiness-photo/budget-email`（`infra/bootstrap/setup.sh` が作る）

## 依存を入れる（リポジトリの直下で）

```bash
npm ci
```

```bash
npm ci --prefix infra
```

## ビルド

Lambda の荷物（`.lambda-build/`。`server/`、`config/`、`public/*.html`、本番の依存。face-api と画面の JS・CSS は入れない）：

```bash
node scripts/build-lambda.js
```

Pages のモック（今までどおり）：

```bash
npm run build:mock
```

## 構成のコードの確かめ（静的なチェック）

CDK のテンプレートの合成（AWS に入らない。アカウント、ホストゾーン、予算の宛先はテスト用の値）。`infra/` の中で実行する：

```bash
npx cdk synth --quiet -c account=123456789012 -c hostedZoneId=Z0123456789TESTZONE -c budgetEmail=budget@example.com
```

（CI の `test.yml` は `lambdaBuildDir=test/fixtures/lambda` も付けて、荷物を作らずに合成する）

準備のスクリプトの構文：

```bash
bash -n infra/bootstrap/setup.sh
```

`cfn-lint`、`cdk diff` は使わない。`cdk diff`（本物の AWS との差分）は AWS の認証が要るので、Environment Provisioning と Deployment Execution の最初の配布で見る。

## ビルドができたことの確かめ

- `node scripts/build-lambda.js` が「Lambda の荷物を作りました」を出し、`.lambda-build/server/lambda.js` がある
- `cdk synth` が `HappinessPhotoCert`、`HappinessPhotoData`、`HappinessPhotoApp` の3つを合成する（`infra/cdk.out/`）
- `npm audit --omit=dev` で本番の依存に既知の脆弱性がない

## よくあるつまずき

| 症状 | 原因と直し方 |
|---|---|
| `cdk synth` が `hostedZoneId` がないと止まる | `-c hostedZoneId=...` を付ける（本番では GitHub の変数 `HOSTED_ZONE_ID`） |
| `cdk synth` が `budgetEmail` がないと止まる | `-c budgetEmail=...` を付ける（本番では `deploy-aws.yml` が SSM の `/happiness-photo/budget-email` から読んで渡す） |
| `cdk synth` が Lambda の荷物がないと止まる | 先に `node scripts/build-lambda.js`、または `-c lambdaBuildDir=test/fixtures/lambda` |
| CDK がお知らせの取得で待つ | `infra/cdk.json` で `notices: false`、`cli-telemetry: false` にしてある。外につながらない環境でも動く |
| 「84 feature flags are not configured」と出る | CDK の情報の表示で、合成の失敗ではない |
