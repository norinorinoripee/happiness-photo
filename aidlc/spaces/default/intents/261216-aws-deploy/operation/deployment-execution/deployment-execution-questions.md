# Deployment Execution の質問

この段階は、本番に配られた版が使えることを確かめます。どの問いも、これまでの決めごとと実行の結果から答えが決まるので、こちらで答えを書きました。

配るのは GitHub Actions で、AI の作業用の環境からは配りません（AI は AWS の鍵を持たない）。そのため、AI の環境での `aws sts get-caller-identity` の確かめは当てはまりません。AWS に入れることは、「AWS に配る」の実行 51600708365 の OIDC の成功で確かめました。

## Q1. [リリース担当] 配る前の確かめは、すべて通っているか

A. 通っている（「テスト」が成功、`main` のブランチ保護が有効、変数と Secrets がそろっている、スモークテスト 200/200）
B. 通っていないものがある
X. Other (please specify)

[Answer]: A（こちらで確かめたもの。`environment-provisioning/validation-report.md`）

## Q2. [リリース担当] データベースの移行（マイグレーション）は要るか

A. 要らない（新しい表で、移す前のデータがない）
B. 要る
X. Other (please specify)

[Answer]: A（こちらで選んだもの。1周目の手元のデータは試し撮りだけで、移す要件もない）

## Q3. [リリース担当] 頼っているサービスは動いているか

A. 動いている（Route 53、CloudFront、API Gateway、Lambda、DynamoDB の読み取り、SSM、部品の S3）。写真の S3 と DynamoDB への書き込みは、スマホの1枚で確かめる
B. 動いていないものがある
X. Other (please specify)

[Answer]: A（こちらで確かめたもの。スモークテストの結果）

## Q4. [リリース担当] いつ配り、いつ確かめるか

A. いま本番にある `9f9a9b8` のアプリを、当日に使う版の候補にする。まずスマホ1台で1枚撮って確かめ、2026-12-28 までに4台で30分テストをする。合格したら 2027-01-02 の終わりまで `main` にマージしない
X. Other (please specify)

[Answer]: A（NFR3 と、Deployment Pipeline の DPQ6 で決めたとおり。本人が「早くこのLOOPを終わらせたい」と希望したため、この段階はスマホ1台の確かめで終え、30分テストは期限つきの残りの作業として記録する。NFR3 は、30分テストに合格するまで「まだ確かめていない」のまま）

## Consolidated Summary Confirmation

Does this all look correct before I generate the artifact?

- 配る前の確かめは、すべて通っている（Q1）
- データベースの移行は要らない（Q2）
- 頼っているサービスは動いている。写真の保存だけは、スマホの1枚で確かめる（Q3）
- いま本番にある版を、スマホ1台で1枚撮って確かめる。それが通れば、この作業（LOOP）は先に終わらせる（Q4）
- 4台の30分テストは、終わらせたあとの残りの作業として12月28日までに行う。合格したら1月2日の終わりまで `main` にマージしない（Q4）

- Looks correct
- Request changes

[Answer]: Looks correct
