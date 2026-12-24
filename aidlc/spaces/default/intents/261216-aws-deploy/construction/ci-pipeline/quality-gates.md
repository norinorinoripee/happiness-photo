# 品質の関門（Quality Gates）— AWS へのデプロイ

出典：`construction/build-and-test/build-and-test-summary.md`（確かめ表）、`construction/build-and-test/test-results.md`、`construction/code-generation/code-summary.md`、`aidlc/spaces/default/memory/team.md`（Testing Posture、Deployment）、`project.md`、この段階の `ci-config.md`。

## マージの前（pull request ごと。「テスト」ワークフロー）

| 関門 | 合格の条件 | 止める段階 | 出典 |
|---|---|---|---|
| 脆弱性 | 本番の依存に high 以上の既知の脆弱性が 0件 | 「テスト」の段階4 | CQ3 |
| 単体と結合のテスト | `npm test` が 1件も失敗しない（今は 42件） | 段階5 | team.md の Testing Posture |
| カバレッジ | `server/` の行カバレッジ 80% 以上（今は 95.73%） | 段階6 | NFR5.1、Testing Contract |
| 構成のテスト | `infra/test/stacks.test.js` が 1件も失敗しない（今は 13件） | 段階8 | NFR5.2 |
| 構成の合成 | `cdk synth` が3つのスタックを合成できる | 段階9 | build-instructions.md |
| マージの条件 | 「テスト」が成功していないと `main` にマージできない（ブランチ保護） | GitHub の設定 | team.md の Way of Working、Deployment |
| コードの書き方 | なし（Prettier、ESLint は入れない） | — | project.md の Code Style（次の AI-DLC の作業で入れる） |

## 配る前と後（`main` への push。「AWS に配る」ワークフロー）

| 関門 | 合格の条件 | 失敗したら | 出典 |
|---|---|---|---|
| 配る前のテスト | 上の「テスト」と同じ（`workflow_call` で呼ぶ） | AWS には何も配らない | cicd-pipeline.md |
| 1本ずつ | 配る処理が同時に1本だけ（`concurrency: deploy-production`、取り消しなし） | 後のものが待つ | NFR3.7 |
| 構成の更新 | CloudFormation の更新が成功する | 自動で前の状態に戻る | NFR3.8 |
| スモークテスト | `/api/healthz` が `{"ok":true}`、`/static/js/team.js` が 200（10秒おきに最大30回） | Actions が失敗になる。戻し方は infra/README.md | NFR3.9、FR4.3 |
| 本番に出す前の人の承認 | 置かない（pull request のマージが本番に出す判断） | — | team.md の Deployment |

## 手元とそろっていること

`test-results.md` で手元で実行した次のコマンドは、CI の段階4〜9と同じです：`npm audit --omit=dev --audit-level=high`、`npm test`、カバレッジのコマンド、`npm ci --prefix infra`、`node --test infra/test/stacks.test.js`、`cdk synth`。Build and Test で記録したビルドとテストのコマンドは、すべて CI の関門で強制されます。

## 関門を外すとき

関門を弱めたり外したりしない（org.md の Testing Posture：品質の目標は下げない）。どうしても外すときは、pull request で `test.yml` を変え、本人が承認してマージする。
