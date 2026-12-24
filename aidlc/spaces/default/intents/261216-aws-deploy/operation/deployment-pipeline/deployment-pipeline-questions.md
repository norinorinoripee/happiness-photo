# Deployment Pipeline の質問

配る仕組みは Code Generation で作った `.github/workflows/deploy-aws.yml` があり、CI Pipeline で「テスト」を最初の段階にしました。project.md の決まり（技術的に答えが一つに決まる問いは聞かずに決めて理由を書く）と、本人の指示「進められる部分は進めていいよ」（2026-12-20）に従い、下の問いはこちらで選んで理由を書きました。どれも、これまでに本人が決めたこと（team.md の Deployment、要件、NFR）から答えが決まります。

## Q1. [リリース担当] 配り方（一度に切り替えるか、少しずつか）

A. 一度に切り替える。CloudFormation のスタックの更新で Lambda の新しい版に切り替わる。少しずつ（カナリア）や青緑は使わない
B. Lambda の別名（alias）と CodeDeploy で、少しずつ切り替える
X. Other (please specify)

[Answer]: A（こちらで選んだもの。使う人は家族と子どもだけで、使う時間も当日の30分。少しずつ切り替えるには、切り替えを見張る数値と知らせが要るが、エラーの知らせは作らない方針（NFR6.3）。だめなときは前の版に戻せばよい（NFR3.9）。CodeDeploy を足すと構成が増え、得るものが少ない）

## Q2. [リリース担当] 環境の段階（dev → staging → prod）

A. 本番の1つだけ。段階はない
X. Other (please specify)

[Answer]: A（Practices Discovery で本人が決めたとおり。team.md の Deployment）

## Q3. [リリース担当] 本番に出す前の承認

A. 置かない。pull request を `main` にマージすることが、本番に出す判断になる。マージの前に「テスト」が必ず通る（ブランチ保護）
X. Other (please specify)

[Answer]: A（Practices Discovery で本人が決めたとおり。team.md の Deployment、CI Pipeline の quality-gates.md）

## Q4. [リリース担当] 戻し方

A. ふつうは前のコミットに戻す pull request をマージする。急ぐときは「AWS に配る」を手で実行して、前のコミットを選ぶ。スタックが途中で止まったときの手順も書く（Code Generation のレビューの R-04）
X. Other (please specify)

[Answer]: A（こちらで選んだもの。NFR3.9 と cicd-pipeline.md のとおり。R-04 の「初回の作成に失敗して ROLLBACK_COMPLETE で残る」場合の直し方を戻しの手順書に足す）

## Q5. [リリース担当] 機能の切り替えスイッチ（feature flag）

A. 使わない。光り方とチームの名前は今までどおり `config/glow.json`、`config/teams.json` で変え、pull request で配る
B. AWS AppConfig などで、配り直さずに切り替える
X. Other (please specify)

[Answer]: A（こちらで選んだもの。途中まで作った機能を隠す必要がなく、切り替えたいのは光り方の設定だけ。それは設定のファイルで足りる（logical-components.md の注意）。AppConfig は構成と手間が増える）

## Q6. [リリース担当] 当日の前に配るのを止める期間

12月28日の30分テストに合格したあと、1月2日の終わりまでは `main` にマージしない（NFR3.10）。

A. 手順書に書き、本人がマージしないことで守る。仕組みで止めることはしない
B. 「AWS に配る」に、この期間は配らない決まりを足す
X. Other (please specify)

[Answer]: A（こちらで選んだもの。マージするのは本人だけ（team.md の Way of Working）なので、本人がマージしなければ配られない。仕組みで止めると、当日どうしても直したいときに止める仕組みを外す手間が増える。どうしても直すときの手順を書く）

## Consolidated Summary Confirmation

Does this all look correct before I generate the artifact?

- 配り方は一度に切り替える（スタックの更新で Lambda の新しい版に切り替わる）。少しずつの切り替えは使わない（Q1）
- 環境は本番の1つだけ。本番に出す前の承認は置かず、`main` へのマージがその判断（Q2、Q3）
- 戻し方は、前のコミットに戻す pull request か、「AWS に配る」を手で実行して前のコミットを選ぶ。スタックが途中で止まったときの直し方も書く（Q4）
- 機能の切り替えスイッチは使わない。光り方などは設定のファイルで変える（Q5）
- 12月28日の30分テストのあと1月2日までは、本人がマージしないことで配るのを止める。手順書に書く（Q6）

- Looks correct
- Request changes

[Answer]: Looks correct
