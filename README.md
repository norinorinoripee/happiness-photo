# 正月親戚会 幸せ度フォト（最初の版）

子どもたちが4チームに分かれ、借りたスマホのブラウザで親戚の写真を撮ると、AI が表情から幸せ度（0〜100点）を出し、点数に応じて写真が光ります。撮った写真はおばあちゃんの前の中央端末に集まり、同じ光り方で並びます。アプリのインストールはいりません。

- 表情の判定は、撮ったスマホのブラウザの中で行います（`@vladmandic/face-api`）。判定の部品とモデルはこのサーバーから配るので、外部の CDN は使いません。
- 写真と点数はサーバーの `data/` に残ります。サーバーを止めて起動し直しても消えません。

## 構成図

本番（`https://photo.ntalab.foo`）の構成です。

### 写真を撮って、中央端末に出るまで

```mermaid
flowchart TB
  phone["📱 撮影ページ<br/>スマホ 4台<br/><b>⭐ ここで AI が採点</b><br/>いちばん笑顔の人の<br/>表情が点数になる"]
  board["🖥️ 中央端末<br/>3秒ごとに<br/>新しい写真をたずねる"]
  cf["CloudFront（世界共通）<br/>photo.ntalab.foo の入口"]
  phone ==>|"写真と点数を送る"| cf
  board ==>|"新しい写真を受け取る"| cf
  subgraph TOKYO["AWS 東京"]
    assets[("S3 部品<br/>画面の JS・CSS<br/>採点 AI のモデル")]
    api["API Gateway<br/>1秒 20件まで"]
    fn["Lambda<br/>Express アプリ"]
    photos[("S3 写真<br/>JPEG")]
    table[("DynamoDB<br/>点数・チーム・番号")]
    ssm["SSM<br/>管理の鍵"]
  end
  cf -->|"画面の部品"| assets
  cf -->|"ページと API"| api
  api --> fn
  fn -->|"写真"| photos
  fn -->|"記録"| table
  fn -->|"起動時に読む"| ssm
  subgraph SUPPORT["AWS 裏方"]
    direction LR
    dns["Route 53<br/>ドメイン名"]
    acm["ACM<br/>HTTPS の証明書"]
    logs["CloudWatch Logs<br/>ログ 30日"]
    budget["Budgets<br/>月 3 ドルの見張り"]
  end
  photos ~~~ dns
  photos ~~~ acm
  table ~~~ logs
  ssm ~~~ budget
  classDef dev fill:#ffe1b3,stroke:#c98a2b,color:#3b2a1a
  classDef edge fill:#e3d7ff,stroke:#7a5cc9,color:#2b1b57
  classDef run fill:#ffd9c7,stroke:#d9622b,color:#4a1d08
  classDef data fill:#d4f0da,stroke:#3f9a55,color:#12391d
  classDef sup fill:#e6ebf2,stroke:#54657d,color:#1b2736
  class phone,board dev
  class cf,api edge
  class fn run
  class assets,photos,table,ssm data
  class dns,acm,logs,budget sup
  style TOKYO fill:#f7f9fc,stroke:#6b7a90,color:#1f2a3a
  style SUPPORT fill:#ffffff,stroke:#6b7a90,color:#1f2a3a
```

<sub>出典：infra/lib/app-stack.js:36,47,66,71,74,80,97,131,136,156,190、infra/lib/data-stack.js:14,32、infra/lib/cert-stack.js:16、public/js/team.js:115、public/js/scoring.js:15、public/js/board.js:7 @ abb8d67</sub>

### マージしてから本番に出るまで

```mermaid
flowchart TB
  merge["main にマージ"] --> test["GitHub Actions<br/>テスト"]
  merge --> pages["GitHub Pages<br/>お試しページを公開"]
  test -->|"通ったら"| oidc["OIDC で AWS に入る<br/>一時的な許可だけを借り<br/>AWS の鍵は置かない"]
  oidc --> sync["S3 部品 に<br/>画面の JS・CSS を書く"]
  sync --> cdk["cdk deploy<br/>Lambda などを更新"]
  cdk --> inv["CloudFront に残った<br/>古い JS・CSS を無効化"]
  inv --> smoke["スモークテスト<br/>photo.ntalab.foo が<br/>200 を返すか"]
  classDef gh fill:#e6ebf2,stroke:#54657d,color:#1b2736
  classDef aws fill:#ffd9c7,stroke:#d9622b,color:#4a1d08
  classDef ok fill:#d4f0da,stroke:#3f9a55,color:#12391d
  class merge,test,pages gh
  class oidc,sync,cdk,inv aws
  class smoke ok
```

<sub>出典：.github/workflows/deploy-aws.yml:40,83,128,138,143,150、.github/workflows/pages-mock.yml @ abb8d67</sub>

## 用意するもの

- Node.js 22 以上、npm
- スマホのモバイル回線から届く場所で動かすサーバー（下の「当日サーバーを置く場所の候補」）

## 起動のしかた

```bash
npm install
EVENT_KEY=<決めた鍵> npm start
```

| 環境変数 | 意味 | 初期値 |
|---|---|---|
| `EVENT_KEY` | 管理の鍵。管理の画面（`/kanri`）で入れる。URL には入らない。**必須、16文字以上、英数字と `-` `_` だけ** | なし（ないと起動しない） |
| `PORT` | サーバーのポート | `3000` |
| `DATA_DIR` | 写真（`photos/<番号>.jpg`）、記録（`photos.json`）、セッションの一覧（`sessions.json`）の保存先。2つ目からのセッションの写真と記録は `sessions/<セッションの番号>/` に入る | `data` |

起動すると、管理の画面（`/kanri`）の URL が表示されます。開いて `EVENT_KEY` の値を入れ、セッションを作ると、QR ページと中央端末を開けます。設定のひな形は `.env.example` にあります（鍵の値はリポジトリに書かないでください）。

## EVENT_KEY の決め方

セッションを作ったり閉じたりできる人を、自分だけにするための管理の鍵です。推測されにくい長い文字列にします。

```bash
node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
```

- 管理の鍵は、管理する人だけが持ちます。家族に渡すのは、セッションの QR か URL です。
- 管理の鍵を変えても、セッションの URL と QR コードはそのまま使えます。
- 管理の鍵を `/e/` のあとに入れた前の形の URL は、「見つかりません」（404）になります。

## セッションの管理

「姉テスト」「お正月」のように、集まりごとにセッションを作ります。写真、撮影ページ、中央端末、QR はセッションごとに分かれます。管理の画面（`/kanri`）を自分の端末で開き、管理の鍵を入れて使います。鍵はその端末に残ります。消すときは「この端末から鍵を忘れる」を押します。

| すること | どうなるか |
|---|---|
| 新しく作る | 名前（1〜30文字）を付けて作る。そのセッションだけの URL ができる |
| 閉じる | 新しい写真を送れなくなる。写真を見ること、QR と中央端末を開くことは、そのままできる |
| また開く | また撮れるようになる。開いたままの撮影ページと中央端末は、自動で戻る |
| URL を作り直す | 前の URL と QR は使えなくなり、写真は残る。URL が家族の外に漏れたときに使う |

- セッションの URL を知っている人は、そのセッションの写真を見られます（NFR4）。家族にだけ知らせ、SNS やグループ外のチャットには貼らないでください。
- 中央端末のタブレットには管理の鍵を入れず、「中央端末」で開いたページの URL を送って開きます。
- 「これまでのテスト」は、セッションができる前に撮った写真のセッションです。
- セッションは消せません。

## ページ

| ページ | URL | 使う人 |
|---|---|---|
| 管理 | `/kanri` | 管理する人。鍵を入れるまで、一覧は出ない |
| 撮影ページ | `/e/<セッションの鍵>/team/<1〜4>` | 各チームのスマホ。URL でチームが決まるので、選ぶ操作はない |
| 中央端末 | `/e/<セッションの鍵>/board` | おばあちゃんの前のタブレットなど。3秒ごとに新しい写真が加わる |
| QR ページ | `/e/<セッションの鍵>/qr` | 4チームの QR コードを並べて表示する |
| あそびかた | `/asobikata` | 遊び方の説明。鍵なしで開けるので、鍵、写真、名前は書かない。QR ページの「あそびかたを みる」からも開ける |

セッションの鍵は、セッションを作ったときに自動で決まります。鍵が違う URL はすべて「見つかりません」（404）になります。

## QR ページの使い方

1. 管理の画面で、使うセッションの「QR を開く」を押します（印刷してもよい）。
2. 各チームが、借りたスマホのカメラで自分のチームの QR コードを読み込みます。
3. 開いたページの「しゃしんを とる」を押すと、スマホのカメラが開きます。
4. 同じチームの URL を2台で開いても、どちらの写真もそのチームの写真になります。

QR コードの URL は、QR ページを開いたときのアドレス（ホスト名）で作ります。ホスティング先の公開アドレスで管理の画面を開いてください。

LINE で URL を送ってもかまいません。URL の終わりの `?openExternalBrowser=1` は、LINE の中ではなく普通のブラウザで開かせる印です。Android では、アプリの中で開くとカメラが開かず写真選びになることがあります。そのときは撮影ページに、普通のブラウザで開く案内が出ます。

## 光り方の変え方

`config/glow.json` の `tiers` を編集します。コードを直す必要はありません（FR3.1）。

```json
{ "min": 70, "label": "きらきら", "color": "#ffb300", "level": 2 }
```

- `min`：この点数以上でこの段階になる（いちばん大きい `min` の段階が選ばれる。並び順は自由）
- `label`：画面に出る名前
- `color`：光の色
- `level`：光り方の強さと飾り。`0`（ほんのり。弱い光だけ）、`1`（ふんわり。ハートと星が少し）、`2`（きらきら。ハートと星がたくさん）、`3`（まぶしい。虹色の枠、夜空、花火）。光の見た目は `public/css/glow.css`、飾りの数と長さは `public/js/effects.js`

点数は「ひとけたずつ」発表します。2つの数字が回り、先に一の位、最後に前の数字が止まります。止まった瞬間に、どの段階でも星がはじけます。発表の長さは、スマホは `public/js/effects.js`、中央端末は `public/js/board-feed.js` で決めています。

端末の「動きを減らす」設定がオンのときは、飾りと数字の回転をやめて、光と点数だけを出します。

撮影の途中でページが落ちた端末では、読み込み直したあと、そのタブを閉じるまで飾りと光の動きをやめて軽くします。

保存したら、撮影ページと中央端末を再読み込みすると新しい設定になります。サーバーの再起動はいりません。チームの名前は `config/teams.json` で変えられます。

## お題の変え方

撮影ページに出るお題は `config/topics.json` に書きます。1つ40文字までの文字列の配列です。保存して撮影ページを再読み込みすると変わります。空の一覧（`[]`）にすると、お題は出ません。

## 写真のひとこと

本番では、写真を送ると AI が写真を見て、実況ふうのひとことを作ります。点数の発表のあとにスマホに出て、中央端末と履歴にも残ります。お題ができていると判断したときは「⭐ おだい クリア！」も出ます。点数には影響しません。AI が失敗したときは、ひとことが出ないだけで、撮影と送信はそのまま続けられます。

- 写真とお題は、日本の中（東京か大阪）の Amazon Bedrock に送られます。
- AI のモデルは `infra/config.js` の `commentModelId` で決めます。別のモデルに替えるときは `jp.` で始まる名前にします。空文字（`''`）にすると、ひとことだけが止まります。どちらも、`main` にマージして配ると変わります。
- モデルの替え方と、ひとことが出ないときの見方は `infra/README.md` の「写真のひとこと（Bedrock）」にあります。
- 手元のサーバー（`npm start`）では、ひとことは出ません。

## テスト

```bash
npm test
```

単体テストの一覧は `aidlc/spaces/default/intents/261216-happiness-photo-app/construction/code-generation/unit-test-instructions.md` にあります。カメラ、表情の判定モデル、光る演出の見た目はブラウザの中でしか動かないため単体テストには含めず、下の「本番前の30分テスト」で確かめます。

## 本番前の30分テスト（NFR1、NFR2）

1. 当日と同じ場所でサーバーを起動し、管理の画面でテスト用のセッションを作ります。
2. 4台のスマホの **Wi-Fi を切り**、モバイル回線だけにします。中央端末も同じ回線の条件にします。
3. QR ページから4チームの撮影ページを開き、中央端末で中央端末のページを開きます。
4. 30分間、4台で撮影を繰り返します。次を確かめます。
   - 笑顔の写真のほうが、無表情の写真より点数が高い（FR2）
   - 顔が写っていない写真では「かおが みつからなかったよ。もういちど とってね。」と出て、すぐ撮り直せる（FR2.1）
   - 点数に合った光り方で光る。中央端末でも同じ段階で光る（FR3、FR4.1）
   - 中央端末を操作しなくても、写真が一覧に加わる（FR4）
   - 送るのに失敗したときは、しばらくして「もういちど おくる」で送り直せる。送れないまま次を撮っても、前の写真は残り、一緒に送られる（ページを閉じると消える）
5. アプリの不具合でその後の撮影ができなくなった回数を数えます。0回なら合格です（NFR1）。待ち時間の長さは不合格の理由にしません（NFR3）。
6. サーバーを止めて起動し直し、中央端末に写真と点数が残っていることを確かめます（FR5）。
7. `config/glow.json` を変えて再読み込みし、光り方が変わることを確かめます（FR3.1）。

## 当日サーバーを置く場所の候補

スマホはモバイル回線でつながるので、サーバーはインターネットから届く必要があります。どれにするかは Build and Test で決めます。

- 手元の PC で起動し、トンネル（Cloudflare Tunnel、ngrok など）で HTTPS の公開アドレスを付ける
- 小さなクラウドのサーバー（VPS、Render、Fly.io など）。`data/` が再起動で消えない「永続ディスク」を付けること
- どの場合も、HTTPS のアドレスで公開するのがおすすめです（鍵入りの URL が通信の途中で読まれないようにするため）

## 追跡表（要件と作ったもの）

| 要件 | 作ったもの | 確かめ方 |
|---|---|---|
| FR1 インストールなしで撮って送る | `public/team.html`、`public/js/team.js`、`server/app.js`（`POST /api/e/:key/photos`） | `test/app.test.js`、30分テスト |
| FR1.1 チームごとの URL / QR | `GET /e/:key/team/:team`、`GET /api/e/:key/qr`、`public/qr.html`、`config/teams.json` | `test/app.test.js` |
| FR2 表情から 0〜100 点 | `public/js/scoring.js`、`public/js/team.js`（face-api） | `test/scoring.test.js`、30分テスト |
| FR2.1 顔なしは知らせて撮り直し | `public/js/scoring.js`（`null`）、`public/js/team.js` | `test/scoring.test.js`、30分テスト |
| FR2.2 何人もいれば最高点 | `public/js/scoring.js` | `test/scoring.test.js` |
| FR3 点数で光る（スマホ） | `public/js/glow.js`、`public/css/glow.css` | `test/glow.test.js`、30分テスト |
| FR3.1 光り方をコードなしで変える | `config/glow.json`、`GET /api/e/:key/config` | `test/glow.test.js`、`test/app.test.js` |
| FR4 中央端末に集まる | `public/board.html`、`public/js/board.js`、`GET /api/e/:key/photos?after=` | `test/store.test.js`、`test/app.test.js` |
| FR4.1 中央端末でも同じ段階で光る | `public/js/glow.js`（スマホと共通） | `test/glow.test.js`、30分テスト |
| FR5 写真と点数が残る | `server/store.js`（`data/photos.json`、`data/photos/`、`data/sessions.json`、`data/sessions/`） | `test/store.test.js`、30分テスト |
| NFR1 30分止まらない | 失敗しても次の撮影・問い合わせを続ける作り、サーバーの 500 処理 | 30分テスト |
| NFR2 モバイル回線 | 写真を長い辺 1280px に縮めて送る、モデルを自前で配る | 30分テスト |
| NFR4 家族だけが見られる | セッションの鍵が入った URL、鍵が違えば 404（`server/sessions.js`、`server/app.js`） | `test/sessions.test.js`、`test/app.test.js` |

## モック（GitHub Pages）

サーバーなしで画面を試せるモックを GitHub Pages に公開します。本物の `public/` の画面と JS をそのまま使い、サーバーへの通信だけを `mock/mock-api.js` に置きかえています。

- 写真と点数は、開いたブラウザの IndexedDB にだけ残ります。ほかのスマホや中央端末には届きません。
- 鍵と管理の画面はありません。家族の写真を撮って試すときは、公開ページであることに気をつけてください（写真はブラウザの外には出ません）。
- main に push すると `.github/workflows/pages-mock.yml` が作って公開します。
- 手元で作るとき: `MOCK_BASE_URL=http://localhost:8080/ npm run build:mock` で `dist-mock/` ができます。
