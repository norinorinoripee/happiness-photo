# 配り方（Deployment Strategy）— AWS へのデプロイ

出典：`construction/infrastructure-design/cicd-pipeline.md`、`infrastructure-specification.md`、`construction/ci-pipeline/quality-gates.md`、`construction/nfr-design/reliability-design.md`（配る処理）、この段階の質問ファイル `deployment-pipeline-questions.md`（DPQ<n>）。

## 選んだ配り方：一度に切り替える（DPQ1）

| 部品 | 切り替わり方 | 切り替わっている間 |
|---|---|---|
| Lambda | CloudFormation のスタックの更新で、関数のコードが新しい版になる。次の呼び出しから新しい版が動く | 数秒、古い版と新しい版が混ざることがある |
| 画面の部品とモデル（S3） | `aws s3 sync` で上書きと追加。古いファイルは消さない | `/static/*` は無効化まで最大1日、`/vendor/*` は7日、古いものが配られることがある |
| 構成（CloudFront、API Gateway、DynamoDB、S3 の設定） | CloudFormation の更新。失敗すれば自動で前の状態に戻る | 変わる資源による（CloudFront の設定は数分） |
| 写真と記録 | 変わらない（データのスタックは削除の方針 `RETAIN`、削除保護） | — |

### 選んだ理由と、選ばなかったもの

| 配り方 | 選ばなかった理由 |
|---|---|
| 少しずつ（カナリア、Lambda の別名と CodeDeploy） | 使う人が少なく、時間も当日の30分だけ。少しずつ切り替えるには、切り替えを見張る数値と知らせが要るが、エラーの知らせは作らない方針（NFR6.3）。構成と費用が増える |
| 青緑（2つの環境を切り替える） | 環境が2つ要り、費用と手間が倍になる（NFR1.2） |

### 混ざっても壊れない前提

部品（画面の JS）と Lambda が一時的に混ざっても動くのは、画面の JS と API の形を変えない間だけです（reliability-design.md の配る処理）。形を変えるときは、古い形も受け付ける Lambda を先に配ってから画面を変えます。今回の作業では形を変えません。

## いつ配るか

| 期間 | 配り方 |
|---|---|
| ふだん | pull request をマージすれば自動で配る |
| 12月28日まで | 本番の URL で30分テストを行う（NFR3.3）。だめなら直して配り直し、もう一度30分テスト |
| 12月28日（合格）〜1月2日の終わり | **`main` にマージしない**（NFR3.10、DPQ6）。本人がマージしないことで守る |
| 1月2日の当日に、どうしても直すとき | 直した pull request を「テスト」が通ってからマージする。配ったあと、本番の URL で1台のスマホで数枚撮り、中央端末に届くことを確かめる。だめなら rollback-runbook.md で前の版に戻す |
| 1月1日までに30分テストに合格できないとき | 1周目の手元の PC とトンネルに戻す（rollback-runbook.md の「手元の PC に戻す」） |

## 配ったあとの確かめ

| 確かめ | だれが | いつ |
|---|---|---|
| `/api/healthz` と `/static/js/team.js`（スモークテスト） | Actions が自動 | 毎回 |
| 撮影ページで1枚撮り、中央端末に届く | 本人 | 初回と、当日の前の最後の配布のあと |
| 30分テスト | 本人と家族 | 12月28日まで |
