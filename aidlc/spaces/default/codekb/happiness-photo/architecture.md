# アーキテクチャ

## Architecture Analysis

### System Overview

ブラウザの画面、Express のサーバー、写真と記録の置き場からなる小さな Web アプリです。顔と表情の判定はスマホのブラウザの中で行い、サーバーは判定をしません。本番は AWS（東京）の `https://photo.ntalab.foo` です。同じアプリを手元の PC でも動かせます。

### Architectural Style

サーバーレスに載せた、ひとつのアプリ（モノリス）です。Express のアプリ1つを、Lambda 1つで動かしています。

- 入口は2つあります。手元用の `server/index.js` と、AWS 用の `server/lambda.js` です。どちらも `server/app.js` の `createApp` を使います。
- 置き場は差し替えられます。手元はファイル、AWS は S3 と DynamoDB で、同じつなぎ口を持ちます（セッションの5つと `photosOf(番号)`。写真の6つは `photosOf` の先にある）。**写真の記録をあとから書きかえるのは、ひとことを足すときだけです。** セッションの記録は、閉じる、また開く、URL を作り直すときに書きかわります。
- 待ち行列や、あとから動く処理はありません。ひとことも、撮影ページが保存のあとに別の要求で頼み、その要求の中で作り終えます。

### Component Relationships

本番の構成です。

```mermaid
flowchart LR
  user["スマホ・中央端末・QR ページ・管理の画面"]
  dns["Route 53"]
  cf["CloudFront"]
  cert["ACM 証明書 us-east-1"]
  assets["S3 画面の部品と face-api"]
  api["API Gateway HTTP API"]
  fn["Lambda Express アプリ"]
  photos["S3 写真"]
  table["DynamoDB セッションと記録と番号"]
  ssm["SSM 管理の鍵"]
  logs["CloudWatch Logs"]
  bedrock["Bedrock 東京と大阪"]
  user -->|"名前を引く"| dns
  dns -->|"別名レコード"| cf
  user -->|"HTTPS"| cf
  cert -->|"TLS の証明書"| cf
  cf -->|"static と vendor OAC"| assets
  cf -->|"それ以外 キャッシュなし"| api
  api --> fn
  fn -->|"画像の読み書き"| photos
  fn -->|"記録の読み書き"| table
  fn -->|"起動時に一度だけ読む"| ssm
  fn --> logs
  fn -->|"写真とお題を見せる"| bedrock
```

文字での説明：利用者は Route 53 で名前を引き、CloudFront に HTTPS でつなぎます。CloudFront は `/static/*` と `/vendor/*` を部品の S3 から返し、それ以外は API Gateway を通して Lambda に渡します。Lambda は写真を S3 に、セッションと記録を DynamoDB に置き、管理の鍵を SSM から読み、写真とお題を Bedrock に見せてひとことを作り、ログを CloudWatch Logs に出します。**写真も Lambda を通して返り、CloudFront から写真の S3 へ直接はつながりません。**

配る仕組みです。

```mermaid
flowchart LR
  merge["main へのマージ"] --> test["テスト"]
  test --> oidc["OIDC で配る用のロールを借りる"]
  oidc --> email["SSM から予算の宛先を読む"]
  email --> build["Lambda の荷物を作る"]
  build --> sync["部品を S3 に書く"]
  sync --> cdk["cdk deploy 3つのスタック"]
  cdk --> inv["CloudFront の static を無効化"]
  inv --> smoke["スモークテスト"]
  merge --> pages["GitHub Pages のモックを公開"]
```

文字での説明：`main` にマージすると、テスト、AWS への配布、スモークテストが順に動きます。初回だけは部品の S3 がまだないので、`cdk deploy` が部品の書き込みより先になります。GitHub Pages のモックの公開は、別のワークフローで並んで動きます。

### AWS のスタックと資源

| スタック | リージョン | 作り方 | 主な資源 |
|---|---|---|---|
| `HappinessPhotoCert` | `us-east-1` | CDK | ACM の証明書（DNS で確認） |
| `HappinessPhotoData` | `ap-northeast-1` | CDK | 写真の S3、DynamoDB の表 |
| `HappinessPhotoApp` | `ap-northeast-1` | CDK | 部品の S3、Lambda、ロググループ、HTTP API、CloudFront、Route 53 の A と AAAA、配る用のロールに付けるポリシー、AWS Budgets |
| `HappinessPhotoGitHubOidc` | `ap-northeast-1` | `setup.sh`（CloudFormation） | OIDC のプロバイダー（なければ作る）、配る用のロール、実行の権限のポリシー |
| `HappinessPhotoCDKToolkit` | 両方 | `setup.sh`（`cdk bootstrap`、識別子 `hpphoto`） | CDK が使うロールと S3 |

App スタックは、Cert と Data のスタックに依存します。証明書はリージョンをまたいで参照します（`crossRegionReferences`）。Route 53 のホストゾーンは既存のもので、CDK は作らずに参照だけします。SSM の2つの値（管理の鍵、予算の宛先）は `setup.sh` が入れます。

| 資源 | 設定 |
|---|---|
| CloudFront | TLS 1.2 以上、HTTP は HTTPS へ転送、HTTP/2 と HTTP/3、`PriceClass_200` |
| `/static/*` | CloudFront で1日、ブラウザで 300秒持つ |
| `/vendor/*` | CloudFront で7日、ブラウザで7日持つ |
| それ以外（ページの HTML と API の全部） | API Gateway と Lambda へ。キャッシュしない。Host 以外のヘッダーを渡す。**新しいページのパスも、クエリ文字列も、CloudFront と API Gateway を変えずに Lambda へ届く**（`ALL_VIEWER_EXCEPT_HOST_HEADER`） |
| HTTP API | 1秒 20件、一時的に 40件まで。Lambda を待つ上限は 15秒（サービスとしての上限は 30秒） |
| Lambda | Node.js 22、arm64、512MB、15秒。同時に動く数の指定はない。くわしくは下の「Lambda の設定と権限」 |
| 写真の S3 | 非公開、SSE-S3、バージョニング、古い版は 30日で消す、`RETAIN` |
| 部品の S3 | 非公開、SSE-S3、CloudFront の OAC だけが読める、`RETAIN` |
| DynamoDB | オンデマンド、削除保護、`RETAIN` |
| ロググループ | 30日 |
| 予算 | 月 3 ドル。実額 80% と見込み 100% でメール |

### Lambda の設定と権限

| 項目 | 今の値 |
|---|---|
| 入口 | `server/lambda.handler` |
| 環境変数 | `EVENT_KEY_PARAM`、`PUBLIC_BASE_URL`、`PHOTOS_BUCKET`、`TABLE_NAME`、`COMMENT_MODEL_ID` の5つだけ |
| S3 の権限 | 写真のバケットの `photos/*` に `GetObject`、`PutObject`、`DeleteObject` |
| DynamoDB の権限 | 記録の表に `grantReadWriteData`。中身は `GetItem`、`BatchGetItem`、`Query`、`Scan`、`ConditionCheckItem`、`PutItem`、`UpdateItem`、`DeleteItem`、`BatchWriteItem`、`DescribeTable` など。表の中のキーでは絞っていないので、**同じ表に新しい種類の項目を足しても、権限は変えなくてよい** |
| SSM の権限 | 鍵のパラメータ1つに `GetParameter` |
| Bedrock の権限 | `bedrock:InvokeModel` だけ。対象は、設定した推論プロファイル1つと、それを通したときの東京・大阪のモデル。モデルの名前が空なら権限も付かない |

配るときの権限（`infra/bootstrap/github-oidc.yaml` の `happiness-photo-cfn-exec`）は次のとおりです。

- `HappinessPhoto*` のロールに `iam:PutRolePolicy` ができます。**Lambda のロールに `bedrock:*` の権限を足す変更は、`cdk deploy` だけで通り、`setup.sh` のやり直しはいりません。** permissions boundary はなく、足せる権限の中身に歯止めもありません。
- 許しているサービスは、CloudFormation、S3、DynamoDB、Lambda（`function:HappinessPhoto*`）、API Gateway、CloudFront、ACM、Route 53、IAM、Logs、Budgets、SSM の読み取りです。SQS、SNS、EventBridge、Step Functions、Bedrock の資源（推論プロファイルやガードレール）は作れません。Lambda のイベントソースマッピング（DynamoDB Streams など）も、対象の ARN に入っていません。これらを使うなら `github-oidc.yaml` を直し、`setup.sh` をもう一度実行します。

### Data Flow

- 画像：スマホで長い辺 1280px に縮めた JPEG → JSON の中の base64 → Lambda → S3 の `photos/<UUID>.jpg`
- 記録：DynamoDB の1つの表に、`pk="photo#<セッションの番号>"`、`sk=番号` で `team`、`score`、`file`、`createdAt` を置きます。お題があるときだけ `topic` も置きます。空の項目は作りません
- ひとこと：同じ記録に、AI に頼んだ印 `commentRequestedAt`、できたら `comment`、お題ができていたら `topicClear` を足します。印は画面に返しません
- セッション：同じ表に、`pk="session"`、`sk=番号` で `name`、`secret`、`status`、`createdAt`、`closedAt` を置きます。セッション1の写真と数え上げだけは、前からある `pk="photo"` と `pk="counter"` のままです
- 番号：`pk="counter#<セッションの番号>"`、`sk=0` の `n` で、セッションごとに数えます。数え上げ、記録、「セッションがひらいている」の確かめは1つのトランザクションです。数え上げは毎回 `Put` で項目ごと置きかえます
- 設定：`config/` は Lambda の荷物に入り、必要な要求のたびに読みます。本番で変えるには配り直しが必要です
- 光り方の段階は保存しません。画面が点数から毎回選びます
- URL：保存しません。サーバーが、返事のたびにアドレスの元とセッションの鍵から組み立てます（下の「URL ができて使われるまで」）

### Key Design Decisions

| 決めたこと | 結果 |
|---|---|
| 判定をブラウザで行う | サーバーは軽い。一方、点数は送られた値を信じる |
| セッションの鍵が入った URL でだけ写真を守る | ログインがいらない。URL が漏れると、そのセッションの写真を誰でも見られる。漏れたら URL を作り直す |
| 管理の鍵を URL に入れない | `x-admin-key` ヘッダーでだけ送り、端末の localStorage に覚える。QR や URL から管理の鍵は漏れない |
| 閉じたかどうかを、写真のトランザクションの中でも確かめる | 閉じたあとに写真が増えない |
| 3秒ごとの問い合わせ | 仕組みが簡単。中央端末への反映は最大で約3秒遅れる |
| 番号の順番をトランザクションで守る | `after` の問い合わせで写真を取りこぼさない |
| 中央端末は、最後の番号より新しい記録だけを求める | 通信が軽い。あとからできるひとことは、待っている写真があるときだけ `after` を戻して受け取る（1枚60秒まで） |
| ひとことを、写真の送信と別の要求で作る | AI が遅くても失敗しても、撮影と送信は止まらない |
| ひとことのモデルを `infra/config.js` の1か所で決める | 今は `jp.amazon.nova-2-lite-v1:0`。空文字ならひとことだけが止まる。`jp.` で始まらない名前は合成で止める |
| 前からある写真をセッション1（「これまでのテスト」）として扱う | 記録も画像も動かさない。最初に一覧を開いたときに、セッションの記録だけを作る |
| 中央端末と履歴は、開くとそのセッションの最初からの全部を出す | 区切って読む仕組みはない |
| お題は、読めなくても空の一覧で続ける | お題の設定が壊れても、撮影は止まらない |
| 写真を `private, no-store` で返す | 途中にもブラウザのキャッシュにも残らない。画面を開き直すと、画像は毎回 Lambda から読み直しになる |
| 写真の置き場を別のスタックにする | アプリを作り直しても写真に触れない |

### Improvement Opportunities

画面の分かっている問題とリスク、技術的負債は [code-quality-assessment.md](code-quality-assessment.md) にまとめています。構成では、次の点が分かっています。

- 環境は本番だけで、配る前に同じ構成で試す場所はありません。
- 流量の上限は、ページ、API、写真の画像で共通です。4台のスマホと中央端末の要求を合わせて数えます（`/static/*` と `/vendor/*` は含みません）。
- 写真の縮小版（サムネイル）はなく、一覧と履歴でも保存した JPEG をそのまま返します。
- 監視の画面とエラーの知らせはありません（作らないと決めたもの）。
- API Gateway の既定の URL は止めていません。鍵の確認は、その URL でも働きます。

## Interaction Diagrams

### 撮って、光って、中央端末に出るまで

```mermaid
sequenceDiagram
  participant P as 撮影ページ
  participant CF as CloudFront
  participant S as Lambda
  participant D as S3 と DynamoDB
  participant B as 中央端末ページ
  P->>CF: ページと設定を求める
  CF->>S: キャッシュせずに渡す
  S-->>P: HTML と teams と tiers と topics
  P->>CF: JS と CSS と判定モデルを求める
  CF-->>P: 部品の S3 の中身を返す
  P->>P: お題を見て撮る、縮める、判定する、点数を出す
  P->>P: 発表を始める（終わりは待たない）
  P->>S: 写真、点数、お題を送る
  S->>D: 画像を書き、ひらいていれば番号と記録を書く
  D-->>S: 記録
  S-->>P: 201 と記録
  P->>P: 発表も終わったら、履歴の先頭に足してお題を変える
  loop 前の処理が終わって3秒ごと
    B->>S: 最後の番号より新しい記録を求める
    S->>D: 記録を読む
    S-->>B: 新しい記録
    B->>S: 写真を求める
    S->>D: 画像を読む
    S-->>B: JPEG
  end
  B->>B: 1枚ずつ大きく出して演出し、一覧に足す
```

文字での説明：撮影ボタンは、隠れたファイル選択（`capture="environment"`）を押すだけです。**カメラが開くか、撮ってある写真の一覧が出るかは、ブラウザが決めます。** 撮影ページは設定と判定モデルを読み、写真を縮めて点数を出します。**送る前に発表を始め、終わりを待たずに送ります。** 発表と送信の両方が終わると、201 で返った記録と手元の画像で履歴の先頭に1枚足し、次のお題に変えます。送った写真は S3 と DynamoDB に残ります。中央端末は、前の問い合わせが終わって3秒たつたびに新しい記録を求めます。開いたときの写真は一覧に並べるだけで、あとから届いた写真は1枚ずつ大きく出してから一覧の先頭に足します。図では省きましたが、Lambda とのやりとりはすべて CloudFront と API Gateway を通ります。

### 写真の受付から保存まで

`POST /photos` の中で順に行うことです。

1. API Gateway（流量の上限）→ Lambda → 鍵の形の確認 → JSON を読む（5.8MB まで）→ セッションの記録を引いて鍵を比べる → ひらいているかを見る。**本文を読むのは、記録を引くより先です。** Lambda では、待っている間に本文が読めなくなるためです
2. `team`、`score`、`topic`、`image` を確かめ、画像を Buffer にする（`server/app.js`）
3. `photosOf(番号).add`：画像を S3 に書く → 数え上げを読む → 数え上げと記録を、セッションがひらいているときだけ1つのトランザクションで書く
4. 201 と記録を返す。3 が失敗すると、画像を消して 500 を返す。閉じていたときは 409（`code: "closed"`）

- 画像の Buffer があるのは、この要求の中だけです。あとで使うには `readImage` で S3 から読み直します。
- 送信、S3、DynamoDB のどれにも、個別の時間の上限はありません。全体を 15秒の上限が囲みます。
- **15秒をこえると、保存が終わっていても撮影ページには失敗に見えます。**「もういちど おくる」を押すか、次の写真を撮ると、同じ写真が別の番号で2枚残ります。二重の受付を見分ける仕組みはありません。
- Lambda は返事をしたあとに止まるので、返事のあとに続ける処理は当てにできません。

### ひとことが出るまで

```mermaid
sequenceDiagram
  participant P as 撮影ページ
  participant S as Lambda
  participant D as S3 と DynamoDB
  participant A as Bedrock
  participant B as 中央端末ページ
  P->>S: 送り終えた写真のひとことを頼む
  S->>D: 頼んだ印を付ける
  S->>D: 画像を読む
  S->>A: 写真とお題を見せる
  A-->>S: ひとことと、お題の結果
  S->>D: 記録に足す
  S-->>P: ひとこと入りの記録
  P->>P: 発表のあとに出し、履歴にも足す
  B->>S: 待っている写真の番号まで戻して問い合わせる
  S-->>B: ひとこと入りの記録
  B->>B: 大きな表示と一覧に足す
```

文字での説明：撮影ページは、送り終えるとすぐに `POST /photos/:id/comment` を呼びます。待つ間も次を撮れます。サーバーは条件つきの書きかえで印を付け、1枚につき1回だけ AI を呼びます。時間の上限は、AI が11秒、撮影ページが14秒、Lambda が15秒です。次の写真を選んだあとに届いたひとことは、履歴にだけ足します。中央端末は、最初の一覧より後に届いた写真のひとことだけを、60秒まで待ちます。

### 履歴が出るまで

撮影ページは、判定モデルを読み終えてから `GET /photos?after=0` を1回だけ呼びます。全チーム分が返り、画面で自分のチームに絞ります。6枚ずつ出し、画像は1枚ずつ順に読みます。一覧の返事は、進行中の点数の発表が終わるまで使いません。読めなかったときは、次に送れたときに読み直します。定期的な読み直しはありません。出した1枚に、あとから足されるのは自分で送った写真のひとことだけです。

### QR コードを出すまで

QR ページは `GET /api/e/:key/qr` を呼びます。サーバーは、本番では `PUBLIC_BASE_URL`、手元では受け取った Host を元に、4チームの URL と QR の画像を作って返します。

### URL ができて使われるまで

```mermaid
sequenceDiagram
  participant K as 管理の画面
  participant S as Lambda
  participant Q as QR ページ
  participant P as 撮影ページ
  K->>S: 管理の鍵で一覧を求める
  S-->>K: セッションごとの qrUrl と boardUrl
  K->>K: qrUrl をコピーする、または新しいタブで開く
  Q->>S: セッションの鍵で QR を求める
  S-->>Q: チームごとの url と QR の画像、boardUrl
  P->>S: QR の url で撮影ページを開く
  S-->>P: 鍵を確かめて HTML を返す
```

文字での説明：URL を組み立てる場所は、`server/app.js` の2か所だけです。管理の一覧の `toAdminSession` が `qrUrl` と `boardUrl` を、`/api/e/:key/qr` が `items[].url`、QR の画像、`boardUrl` を作ります。画面は受け取った URL をそのまま使います。どのページも鍵とチームを `location.pathname` だけから取り出し、クエリ文字列は見ません。**そのため、`?openExternalBrowser=1` などが付いた URL でも、3つのページはそのまま開いて動きます。**

### セッションを閉じる・また開く・URL を作り直す

- 閉じる：撮影ページは、開いたときか送ったとき（409）に気づき、撮影ボタンとお題を隠して知らせを出します。中央端末は次の問い合わせで「おわりました」を出します。写真を見ることと、ひとことを足すことは続きます。
- また開く：閉じている撮影ページは、10秒ごとに `config` を聞いて自分で戻ります。送れていない写真は残っています。
- URL を作り直す：前の URL はページも API も 404 です。開いたままの画面は「この QR は もう つかえないよ。」を出します。前の URL で送れていない写真は、送れません。

### うまくいかないとき

| 場面 | 動き |
|---|---|
| 判定モデルを読めない | 読み込み直すボタンを出す。次の撮影でも、もう一度試す。前の写真の結果は残る |
| 顔が見つからない | 結果を隠し、撮り直しをお願いする。送らない。前に送れなかった写真は残る |
| 送れない | 写真を列（`outbox.js`）に残し、「もういちど おくる」を出す。次に撮った写真と一緒に、新しい順に送り直す。ページを閉じると消える |
| 設定や画像を読めない | 前の写真の結果を隠し、知らせを出す |
| ひとことを作れない・間に合わない | ログにだけ書き、画面には何も出さない。1枚につき1回だけ頼むので、失敗してもやり直さない |
| セッションが閉じている（409） | 残りを試さずに全部残し、閉じた知らせを出す。また開いたら送り直せる |
| URL が使えない（404） | 残りを試さずに残し、「この QR は もう つかえないよ。」を出す |
| 管理の操作に失敗 | 管理の画面に理由を出す。404 なら一覧を読み直し、鍵が違えば聞き直す |
| 番号の取り合いに負けた | 最大5回まで試す。だめなら S3 の画像を消してエラーにする |
| お題の設定を読めない | ログに書き、お題の札を出さずに続ける |
| 履歴の一覧を読めない | 「りれきを よみこめなかったよ」と出す。撮影と送信は続く |
| 履歴の画像を読めない | 1.5秒あけて2回までやり直し、だめなら「よみこめなかったよ」と出す |
| 写真を大きく出せない | 写真の枠を隠し、名前と点数だけを出して次へ進む |
| 演出が途中で失敗 | 最後の点数と光は必ず出し、エラーはログにだけ書く |
| 中央端末の問い合わせが失敗 | 知らせを出し、3秒後にまた試す |
| Lambda が起動できない | 500 を返し、次の呼び出しで起動し直す |
