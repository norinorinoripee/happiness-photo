# 戻し方の手順書（Rollback Runbook）— AWS へのデプロイ

出典：`construction/nfr-design/reliability-design.md`（NFR3.8、NFR3.9、NFR3.4）、`construction/infrastructure-design/cicd-pipeline.md`（戻し方）、`construction/code-generation/reviews/review-01.md`（R-04）、`infra/README.md`、この段階の質問ファイル `deployment-pipeline-questions.md`（DPQ4）。

## いつ戻すか

| きっかけ | 例 |
|---|---|
| 「AWS に配る」のスモークテストが失敗した | `/api/healthz` が 200 にならない、`team.js` が 200 にならない |
| 配ったあとに撮影ページや中央端末が動かない | 送れない、一覧が出ない、光らない |
| 当日の 30 分の間に不具合が出て、すぐには直せない | — |

戻しても、写真と記録は消えません（データのスタックは別で、削除の方針 `RETAIN`）。

## 戻し方 1：前のコミットに戻す pull request（ふつう）

所要時間の目安：10〜15分（テストと配る処理の時間）。

1. GitHub の PR の画面で、問題を起こした pull request を開き、**Revert** を押す（GitHub が「元に戻す」pull request を作る）
2. 「テスト」が通るのを待つ
3. マージする → 「AWS に配る」が自動で動き、前の版が配られる
4. 「AWS に配る」の実行がスモークテストまで成功したことを確かめる

## 戻し方 2：手で前のコミットを配る（急ぐとき）

所要時間の目安：8〜12分。`main` の中身は変わらないので、落ち着いたら戻し方 1 か直した pull request で `main` をそろえる。

1. GitHub の **Actions** → **AWS に配る** → **Run workflow** を開く
2. `ref` に、前にうまく動いていたコミットのハッシュを入れる（前の「AWS に配る」の実行の概要に「配るコミット」として出ている）
3. **Run workflow** を押す
4. スモークテストまで成功したことを確かめる

注意：手で配ったあと、次に `main` へマージすると `main` の最新が配られる。

## スタックが途中で止まったとき（Code Generation のレビューの R-04）

| 状態（CloudFormation の画面で見る） | 意味 | 直し方 |
|---|---|---|
| `UPDATE_ROLLBACK_COMPLETE` | 更新に失敗して、自動で前の状態に戻った | 何もしなくてよい。前の版が動いている。原因を直して配り直す |
| `ROLLBACK_COMPLETE`（初回の作成で失敗） | 初回の作成に失敗し、資源が消えて空のスタックが残った。このままでは更新できない | AWS のコンソールの CloudFormation で、そのスタック（`HappinessPhotoApp` など）を**削除**してから、「AWS に配る」を手で実行する。データのスタック `HappinessPhotoData` は、写真があるなら削除しない（中身が残る設定だが、念のため） |
| `UPDATE_ROLLBACK_FAILED` | 前の状態にも戻れなかった | CloudFormation の画面で **Continue update rollback** を押す。だめなら止まっている資源の名前を控えて、AI-DLC の作業に戻って相談する |
| `*_IN_PROGRESS` のまま長い | CloudFront の更新など、時間がかかるものがある | 30 分は待つ。「AWS に配る」は 60 分で止まる |

## 鍵を入れ替えたとき

1. SSM の `/happiness-photo/event-key` を新しい値にする（`infra/README.md` の「鍵の入れ替えと QR の作り直し」）
2. CloudShell で Lambda の説明を書きかえて、起動し直させる（コマンドは `infra/README.md` の同じところ）。「AWS に配る」を手で実行しても、同じコミットなら AWS では何も変わらず、Lambda は前の鍵のまま動き続けることがある
3. 新しい鍵の QR ページを開き、QR を作り直して配り直す（古い QR と URL は使えなくなる。NFR4.9）

## 手元の PC に戻す（当日までに AWS で合格できなかったとき。NFR3.4）

1. 手元の PC で `npm install`、`EVENT_KEY=<鍵> npm start`（1周目の README のとおり）
2. トンネル（Cloudflare Tunnel、ngrok など）で HTTPS の公開アドレスを付ける
3. **QR を作り直す**：トンネルの公開アドレスで QR ページ（`https://<トンネルのアドレス>/e/<鍵>/qr`）を開き、QR を印刷し直す。AWS の URL の QR は使わない（指摘 R-04）
4. 1周目の30分テストを、その形で行う
5. 写真は手元の `data/` に残る（AWS の写真とは別）

## 戻したあと

- 何が起きたか（時刻、コミット、症状、戻し方）を、Deployment Execution の記録に1行ずつ書く
- 原因を直した pull request を作り、「テスト」が通ってからマージする（12月28日〜1月2日はマージしない期間なので、当日の直し方は deployment-strategy.md のとおり）
