# Deployment Execution の質問 — 履歴、お題、点数発表の演出

どの問いも、これまでの決めごとと確かめの結果から答えが決まるので、こちらで答えを書いた。人に聞くのは、本番に出してよいか（pull request #9 をマージしてよいか）だけにする。

配るのは GitHub Actions で、AI の作業用の環境からは配らない（AI は AWS の鍵を持たない）。そのため、AI の環境での `aws sts get-caller-identity` の確かめは当てはまらない。

## Q1. 配る前の確かめは、すべて通っているか

A. 通っている
B. 通っていないものがある
X. Other (please specify)

[Answer]: A（`construction/build-and-test/test-results.md`。マージの直前に、pull request の CI「テスト」が最新のコミットで通っていることも確かめる）

## Q2. データベースの移行は要るか

A. 要らない
B. 要る
X. Other (please specify)

[Answer]: A（写真の記録に、あってもなくてもよい項目 `topic` が増えるだけ。前の記録はそのまま読める。前の版に戻しても、`topic` は使われないだけで困らない）

## Q3. 頼っているサービスは動いているか

A. 動いている
B. 動いていないものがある
X. Other (please specify)

[Answer]: A（AWS の構成は変えていない。配ったあとのスモークテストで確かめる）

## Q4. いつ配り、いつ確かめるか

A. 2026-12-27 までに配り、5分以上たってからスマホと中央端末で確かめ、4台で30分テストをする。12月28日から 2027-01-02 の終わりまで `main` にマージしない
X. Other (please specify)

[Answer]: A（requirements.md の Constraints、`infra/README.md`）

## 戻し方

pull request #9 を Revert する。急ぐときは「AWS に配る」を手で実行し、`ref` に前の版 `abb8d67` を入れる（`261216-aws-deploy` の `operation/deployment-pipeline/rollback-runbook.md`）。

## マージの承認

2026-12-25、本人が pull request #9 のマージと本番への配布を承認した（「いいよ」）。
