# CI Pipeline の質問

CI は Code Generation で作った `.github/workflows/test.yml` がすでにあり、PR #3 で成功しています（Build and Test の test-results.md）。project.md の決まり（技術的に答えが一つに決まる問いは聞かずに決めて理由を書く）と、本人の指示「進むために必要なものが揃っているなら進めて良い」（2026-12-20）に従い、下の問いはこちらで選んで理由を書きました。

## Q1. [リリース担当] CI の道具

A. GitHub Actions（今の `test.yml`）
B. AWS CodeBuild / CodePipeline
X. Other (please specify)

[Answer]: A（こちらで選んだもの。リポジトリが GitHub にあり、配る処理も GitHub Actions と OIDC で決まっている（project.md の Mandated）。CodeBuild は月額の固定費はないが、GitHub との連携の設定が増える）

## Q2. [リリース担当] ブランチの進め方

A. 作業ブランチから pull request で `main` に入れる。マージコミット（team.md の Way of Working）
X. Other (please specify)

[Answer]: A（こちらで選んだもの。Practices Discovery で本人が決めたとおり）

## Q3. [品質担当] マージの前に必ず通すチェック

A. `test.yml` の「テスト」（`npm test`、`server/` の行カバレッジ 80%、CDK のテスト、`cdk synth`）に加えて、本番の依存の脆弱性のチェック（`npm audit --omit=dev --audit-level=high`）を足す。`main` のブランチ保護で「テスト」を必須にする
B. 今の「テスト」だけ
X. Other (please specify)

[Answer]: A（こちらで選んだもの。org.md の Code Style の考え方と CI の型どおり、脆弱性のチェックはマージの前に止めるのがよい。今の依存では 0 件なので、足しても今は止まらない。Prettier や ESLint は入れない（project.md の Code Style、次の AI-DLC の作業で入れる））

## Q4. [リリース担当] 同じテストが2回動くこと（Code Generation のレビューの R-05）

`main` への push で `test.yml` が単独で動き、`deploy-aws.yml` からも呼ばれるので、同じテストが2回動きます。

A. `test.yml` の `push: main` を外す。`main` では `deploy-aws.yml` が最初の段階として呼ぶので、テストは1回になる。pull request では今までどおり動く
B. 2回動くのをそのままにする
X. Other (please specify)

[Answer]: A（こちらで選んだもの。`main` に入るのは pull request を通したものだけ（project.md の Mandated）で、そこで一度テストが通っている。配る前のテストは `deploy-aws.yml` が行う。無駄な実行が減る）

## Q5. [リリース担当] 成果物の置き場

A. 成果物の置き場（ECR、CodeArtifact など）は使わない。Lambda の荷物は CDK が自分の準備の S3 に置き、部品は部品の S3 に置く（infrastructure-specification.md）
X. Other (please specify)

[Answer]: A（こちらで選んだもの。コンテナもパッケージの配布もないため。費用も増えない）

## Consolidated Summary Confirmation

Does this all look correct before I generate the artifact?

- CI は GitHub Actions のまま（`test.yml`）（Q1）
- 作業ブランチ → pull request → `main`、マージコミット（Q2）
- マージの前のチェックに、本番の依存の脆弱性のチェック（high 以上で失敗）を足す。`main` のブランチ保護で「テスト」を必須にする（本人が GitHub の設定で行う。手順を書く）（Q3）
- `test.yml` の `push: main` を外し、`main` でのテストは「AWS に配る」の最初の段階の1回だけにする（Q4）
- 成果物の置き場は増やさない（Q5）

- Looks correct
- Request changes

[Answer]: Looks correct
