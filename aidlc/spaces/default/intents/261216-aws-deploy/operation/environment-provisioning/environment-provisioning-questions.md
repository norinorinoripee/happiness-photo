# Environment Provisioning の質問

この段階は、Code Generation で作った構成（`infra/`）を AWS に適用し、正しくできたかを確かめます。構成のコードをここで書くことはしません。足りないものがあれば、その名前を挙げて止まります。

設計の問い（VPC やサブネット、アカウントをまたぐ接続など）は、この構成にはありません（VPC を使わない。infrastructure-specification.md）。秘密の値の置き場は SSM に決まっています。ここで聞くのは、構成の足りないところを先に直すかどうかだけです。

## Q1. [プラットフォーム担当] 最初の配布の前に、構成の足りないところを直すか

Code Generation のレビューで「リスクとして受け入れる」とした指摘のうち、次の2つは最初の準備と最初の配布でつまずくおそれが高いものです。

- **R-01**：予算アラートの宛先は、配るときに SSM（`/happiness-photo/budget-email`）から読む作りです。読むのは CDK の配る用のロールですが、そのロールにこのパラメータを読む権限がありません。そのため、初回の配布で `HappinessPhotoApp` が作れずに止まるおそれがあります。
- **R-02**：`setup.sh` の `cdk bootstrap` は、アカウントに共通の CDK の準備（`CDKToolkit`）を作ります。ほかの CDK アプリの準備がすでにあると、その権限をこのアプリ用に上書きし、ほかのアプリが配れなくなります。今は確かめずに上書きします。

A. Code Generation に戻り、この2つを直してから準備する。作業の量は小さく（R-01：配る処理が宛先を読んで CDK に渡す。R-02：`setup.sh` が、すでに準備があれば止めて確かめる）、計画の承認を一度いただく。費用は増えない。おすすめ
B. このまま準備と配布を行い、止まったらその場で直す（R-01 は初回の配布で止まる見込み。直すにはやはり Code Generation に戻る）
X. Other (please specify)

[Answer]: A

（2026-12-24：Code Generation の Part C で R-01 と R-02 を直し、レビューで READY になった。コミット `db66c1e`。）

## Q2. [プラットフォーム担当] 準備と最初の配布の順番

A. `setup.sh` を、マージの前に作業ブランチのものから CloudShell で実行する → GitHub の変数3つ → ブランチ保護 → PR #3 をマージ（最初の配布が自動で動く）
B. 先に PR #3 をマージしてから `setup.sh` を実行し、「AWS に配る」を手で動かす
X. Other (please specify)

[Answer]: A（こちらで選んだもの。B では、マージで動く最初の「AWS に配る」が変数がないために必ず失敗する。A なら、マージの時点で準備がそろっている）

## Consolidated Summary Confirmation

Does this all look correct before I generate the artifact?

- R-01（予算の宛先の渡し方）と R-02（CDK の準備の名前）は、準備の前に直した（Q1、済み）
- 本人が CloudShell で `setup.sh` を一度だけ実行する。AI は AWS の鍵を持たない（Q2）
- 本人が GitHub の変数3つとブランチ保護を設定する（Q2）
- そのあと本人が PR #3 をマージし、GitHub Actions が最初の配布を行う（Q2）
- 準備の結果（`setup.sh` の表示）を本人から聞いて、環境の一覧と確かめの報告を書く

- Looks correct
- Request changes

[Answer]: Looks correct
