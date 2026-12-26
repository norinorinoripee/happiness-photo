# Deployment Execution の質問 — 写真のひとこと（Bedrock）

どの問いも、これまでの決めごとと確かめの結果から答えが決まるので、こちらで答えを書いた。人に聞くのは、本番に出してよいか（pull request #10 をマージしてよいか）だけにする。

配るのは GitHub Actions で、AI の作業用の環境からは配らない（AI は AWS の鍵を持たない）。そのため、AI の環境での `aws sts get-caller-identity` の確かめは当てはまらない。

## Q1. 配る前の確かめは、すべて通っているか

A. 通っている
B. 通っていないものがある
X. Other (please specify)

[Answer]: A（コマンドはすべて成功。FR1.4、NFR2、NFR3 の本番での確かめは、配ったあとに行うと本人が決めた。マージの直前に、CI「テスト」が最新のコミットで通っていることも確かめる）

## Q2. データベースの移行は要るか

A. 要らない
B. 要る
X. Other (please specify)

[Answer]: A（写真の記録に、なくてもよい項目 `comment`、`topicClear`、`commentRequestedAt` が増えるだけ。前の記録はそのまま読める。前の版に戻しても困らない）

## Q3. 頼っているサービスは動いているか

A. 動いている
B. 動いていないものがある
X. Other (please specify)

[Answer]: A（Bedrock の Nova 2 Lite は、本人が AWS の画面で動くことを確かめた。Lambda から呼べるかは、配ったあとに写真を送って確かめる。呼べなくても、ひとことが出ないだけで、ほかは動く）

## Q4. いつ配り、いつ確かめるか

A. 2026-12-27 までに配り、5分以上たってからスマホで写真を10枚以上撮って確かめる。12月28日から 2027-01-02 の終わりまで `main` にマージしない
X. Other (please specify)

[Answer]: A（requirements.md、`infra/README.md`）

## 権限の変更のリスク（operation.md）

Lambda の IAM ロールに、Nova 2 Lite を呼ぶ権限だけを足す（東京の `jp.` プロファイルを通したときだけ、東京と大阪のモデル）。ほかのモデルや、ほかの操作は増えない。イベントの鍵を知る人がひとことを頼めるが、写真1枚につき1回だけなので、料金の増え方は写真の枚数で決まる。月3ドルの予算の通知もある。

## 戻し方

- ひとことだけを止める：`infra/config.js` の `commentModelId` を空文字にしてマージする。
- 全部戻す：pull request #10 を Revert する。急ぐときは「AWS に配る」を手で実行し、`ref` に前の版 `8c4a19c` を入れる。

## マージの承認

2026-12-26、本人が pull request #10 のマージと本番への配布を承認した（「出す」）。
