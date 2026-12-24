# Deployment Execution の質問 — 光り方の強化

どの問いも、これまでの決めごとと確かめの結果から答えが決まるので、こちらで答えを書いた。人に聞くのは、本番に出してよいか（pull request #7 をマージしてよいか）だけにする。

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

[Answer]: A（サーバーと保存する記録は変えていない）

## Q3. 頼っているサービスは動いているか

A. 動いている
B. 動いていないものがある
X. Other (please specify)

[Answer]: A（AWS の構成は変えていない。配ったあとのスモークテストで確かめる）

## Q4. いつ配り、いつ確かめるか

A. いま配り、5分以上たってからスマホと中央端末で光り方を確かめる。そのあと 2026-12-28 までに4台で30分テストをし、合格したら 2027-01-02 の終わりまで `main` にマージしない
X. Other (please specify)

[Answer]: A（requirements.md の Constraints のとおり）

## 戻し方

pull request #7 を Revert する。急ぐときは「AWS に配る」を手で実行し、`ref` に前の版 `b2f9e72` を入れる（`261216-aws-deploy` の `operation/deployment-pipeline/rollback-runbook.md`）。
