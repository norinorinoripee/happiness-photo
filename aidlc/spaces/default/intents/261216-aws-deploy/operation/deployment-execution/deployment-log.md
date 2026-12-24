# 配った記録（Deployment Log）— AWS へのデプロイ

出典：`operation/deployment-pipeline/cd-config.md`、`deployment-strategy.md`、`operation/environment-provisioning/environment-inventory.md`、`construction/build-and-test/test-results.md`、この段階の質問ファイル。時刻は日本時間です。

## いま本番にあるもの

| 項目 | 値 |
|---|---|
| URL | `https://photo.ntalab.foo`（鍵入りの URL で使う） |
| コミット | `9f9a9b8`（PR #4 のマージ） |
| 配った実行 | 「AWS に配る」51600708365（2026-12-24 23:04〜23:05、成功） |
| 配る前のテスト | `npm test` 42件、CDK のテスト 13件がすべて成功（test-results.md） |

## これまでの配布

| いつ | 実行 | コミット | 結果 |
|---|---|---|---|
| 12/24 22:32〜22:34 | 51595288782 の1回目 | `194a9bf`（PR #3 のマージ） | 失敗。OIDC の信頼の条件が、リポジトリの新しい持ち主に合っていなかった。AWS には何も作られていない |
| 12/24 22:39〜22:47 | 51595288782 の2回目 | `194a9bf` | 成功。最初の配布 |
| 12/24 23:05 | 51600708365 | `9f9a9b8` | 成功。スタックは3つとも変更なし |

データベースの移行はありません（新しい表なので、移すデータがない）。

## 戻すとき

`operation/deployment-pipeline/rollback-runbook.md` のとおり、前のコミットに戻す pull request をマージするか、「AWS に配る」を手で実行して `194a9bf` を選びます。2つの版のアプリの中身は同じです。

## 残りの作業

| 作業 | 期限 | だれが |
|---|---|---|
| 4台のスマホで30分テスト（README の「本番前の30分テスト」）。合わせて、試し撮りの写真の扱いを決める | 2026-12-28 | 本人と家族 |
| 合格したら、`main` へのマージを止める | 合格〜2027-01-02 の終わり | 本人 |
| 2027-01-01 までに合格できないときは、手元の PC に戻す | 2027-01-01 | 本人（rollback-runbook.md） |
