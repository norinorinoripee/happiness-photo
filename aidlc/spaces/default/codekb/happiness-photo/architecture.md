# アーキテクチャ

## Architecture Analysis

### System Overview

ブラウザの画面、Express のサーバー、写真と記録の置き場からなる小さな Web アプリです。顔と表情の判定はスマホのブラウザの中で行い、サーバーは判定をしません。本番は AWS（東京）の `https://photo.ntalab.foo` です。同じアプリを手元の PC でも動かせます。

### Architectural Style

サーバーレスに載せた、ひとつのアプリ（モノリス）です。Express のアプリ1つを、Lambda 1つで動かしています。

- 入口は2つあります。手元用の `server/index.js` と、AWS 用の `server/lambda.js` です。どちらも `server/app.js` の `createApp` を使います。
- 置き場は差し替えられます。手元はファイル、AWS は S3 と DynamoDB で、同じつなぎ口（`add`、`list`、`get`、`readImage`）を持ちます。

### Component Relationships

本番の構成です。

```mermaid
flowchart LR
  user["スマホ・中央端末・QR ページ"]
  dns["Route 53"]
  cf["CloudFront"]
  cert["ACM 証明書 us-east-1"]
  assets["S3 画面の部品と face-api"]
  api["API Gateway HTTP API"]
  fn["Lambda Express アプリ"]
  photos["S3 写真"]
  table["DynamoDB 記録と番号"]
  ssm["SSM イベントの鍵"]
  logs["CloudWatch Logs"]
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
```

文字での説明：利用者は Route 53 で名前を引き、CloudFront に HTTPS でつなぎます。CloudFront は `/static/*` と `/vendor/*` を部品の S3 から返し、それ以外は API Gateway を通して Lambda に渡します。Lambda は写真を S3 に、記録を DynamoDB に置き、鍵を SSM から読み、ログを CloudWatch Logs に出します。**写真も Lambda を通して返り、CloudFront から写真の S3 へ直接はつながりません。**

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

App スタックは、Cert と Data のスタックに依存します。証明書はリージョンをまたいで参照します（`crossRegionReferences`）。Route 53 のホストゾーンは既存のもので、CDK は作らずに参照だけします。SSM の2つの値（イベントの鍵、予算の宛先）は `setup.sh` が入れます。

| 資源 | 設定 |
|---|---|
| CloudFront | TLS 1.2 以上、HTTP は HTTPS へ転送、HTTP/2 と HTTP/3、`PriceClass_200` |
| `/static/*` | CloudFront で1日、ブラウザで 300秒持つ |
| `/vendor/*` | CloudFront で7日、ブラウザで7日持つ |
| それ以外 | キャッシュしない。Host 以外のヘッダーを API Gateway に渡す |
| HTTP API | 1秒 20件、一時的に 40件まで。時間の上限は 15秒 |
| Lambda | Node.js 22、arm64、512MB、15秒 |
| 写真の S3 | 非公開、SSE-S3、バージョニング、古い版は 30日で消す、`RETAIN` |
| 部品の S3 | 非公開、SSE-S3、CloudFront の OAC だけが読める、`RETAIN` |
| DynamoDB | オンデマンド、削除保護、`RETAIN` |
| ロググループ | 30日 |
| 予算 | 月 3 ドル。実額 80% と見込み 100% でメール |

### Data Flow

- 画像：スマホで長い辺 1280px に縮めた JPEG → JSON の中の base64 → Lambda → S3 の `photos/<UUID>.jpg`
- 記録：DynamoDB の1つの表に、`pk="photo"`、`sk=番号` で `team`、`score`、`file`、`createdAt` を置きます
- 番号：`pk="counter"`、`sk=0` の `n` で数えます。数え上げと記録は1つのトランザクションです
- 設定：`config/` は Lambda の荷物に入り、必要な要求のたびに読みます。本番で変えるには配り直しが必要です
- 光り方の段階は保存しません。画面が点数から毎回選びます

### Key Design Decisions

| 決めたこと | 結果 |
|---|---|
| 判定をブラウザで行う | サーバーは軽い。一方、点数は送られた値を信じる |
| 鍵入りの URL でだけ守る | ログインがいらない。URL が漏れると誰でも見られる |
| 3秒ごとの問い合わせ | 仕組みが簡単。中央端末への反映は最大で約3秒遅れる |
| 番号の順番をトランザクションで守る | `after` の問い合わせで写真を取りこぼさない |
| 写真を `private, no-store` で返す | 途中にもブラウザのキャッシュにも残らない。画面を開き直すと、画像は毎回 Lambda から読み直しになる |
| 写真の置き場を別のスタックにする | アプリを作り直しても写真に触れない |

### Improvement Opportunities

履歴・お題・演出に関わるリスクと技術的負債は [code-quality-assessment.md](code-quality-assessment.md) にまとめています。構成では、次の点が分かっています。

- 環境は本番だけで、配る前に同じ構成で試す場所はありません。
- 流量の上限は、ページ、API、写真の画像で共通です。4台のスマホと中央端末の要求を合わせて数えます（`/static/*` と `/vendor/*` は含みません）。
- 写真の縮小版（サムネイル）はなく、一覧でも保存した JPEG をそのまま返します。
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
  S-->>P: HTML と teams と tiers
  P->>CF: JS と CSS と判定モデルを求める
  CF-->>P: 部品の S3 の中身を返す
  P->>P: 縮める、判定する、点数を出す
  P->>P: 演出を始める（終わりは待たない）
  P->>S: 写真と点数を送る
  S->>D: 画像を書き、番号と記録を書く
  D-->>S: 記録
  S-->>P: 201 と記録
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

文字での説明：撮影ページは設定と判定モデルを読み、写真を縮めて点数を出します。**送る前に演出を始め、終わりを待たずに送ります。** 201 で返る記録は、撮影ページでは使っていません。 送った写真は S3 と DynamoDB に残ります。中央端末は、前の問い合わせが終わって3秒たつたびに新しい記録を求めます。開いたときの写真は一覧に並べるだけで、あとから届いた写真は1枚ずつ大きく出してから一覧の先頭に足します。図では省きましたが、Lambda とのやりとりはすべて CloudFront と API Gateway を通ります。

### QR コードを出すまで

QR ページは `GET /api/e/:key/qr` を呼びます。サーバーは、本番では `PUBLIC_BASE_URL`、手元では受け取った Host を元に、4チームの URL と QR の画像を作って返します。

### うまくいかないとき

| 場面 | 動き |
|---|---|
| 判定モデルを読めない | 読み込み直すボタンを出す。次の撮影でも、もう一度試す |
| 顔が見つからない | 結果を隠し、撮り直しをお願いする。送らない |
| 送れない | 写真を1枚だけ持っておき、「もう一度 おくる」を出す。次に撮ると置きかわる |
| 番号の取り合いに負けた | 最大5回まで試す。だめなら S3 の画像を消してエラーにする |
| 写真を大きく出せない | 写真の枠を隠し、名前と点数だけを出して次へ進む |
| 演出が途中で失敗 | 最後の点数と光は必ず出し、エラーはログにだけ書く |
| 中央端末の問い合わせが失敗 | 知らせを出し、3秒後にまた試す |
| Lambda が起動できない | 500 を返し、次の呼び出しで起動し直す |
