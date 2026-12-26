# コードの構造

## フォルダ

```text
public/            画面（HTML、css/、js/）
config/            チームの名前、光り方の段階、お題
server/            Express のアプリ、セッションの決まり、2つの入口、2つの置き場
mock/              GitHub Pages のモックだけで使うもの
scripts/           モックと Lambda の荷物を作る。hooks/ は応答の言語の確かめ
test/              アプリのテストと AWS の差し替え
infra/             AWS の構成（CDK）、最初の準備、そのテスト
.github/workflows/ テスト、AWS への配布、モックの公開
data/              手元で動かしたときの写真と記録（Git には入れない）
```

## ファイルの分類

| 分類 | ファイル |
|---|---|
| 画面 | `public/team.html`、`board.html`、`qr.html`、`kanri.html`、`howto.html` |
| 見た目 | `public/css/app.css`（全体）、`public/css/glow.css`（光る演出）、`mock/mock.css` |
| 画面の動き | `public/js/team.js`、`board.js`、`qr.js`、`kanri.js` |
| 画面の部品（テストからも使う） | `public/js/glow.js`、`scoring.js`、`effects.js`、`board-feed.js`、`topics.js`、`history.js`、`comments.js`、`outbox.js`、`kanri-key.js` |
| 入口 | `server/index.js`、`server/lambda.js` |
| 経路と入力の確かめ | `server/app.js` |
| 決まり | `server/sessions.js`（鍵の形、名前、新しい記録） |
| 置き場 | `server/store.js`、`server/aws-store.js` |
| 外のサービスを呼ぶ | `server/commenter.js`（Bedrock） |
| 設定 | `config/*.json`、`infra/config.js`、`infra/cdk.json`、`.env.example` |
| 構成 | `infra/bin/app.js`、`infra/lib/*.js`、`infra/bootstrap/*` |
| ビルド | `scripts/build-mock.js`、`scripts/build-lambda.js` |

## 撮影ページの流れ

`public/js/team.js` の順番です。

1. `start`：URL の道（`location.pathname`）から鍵とチームを決め、`loadConfig` で設定とセッションの名前・状態を読み、お題を出し、撮影ボタンを使えるようにしてから、判定モデルを読みます。最後に履歴を読みます。閉じていれば、判定モデルは読まずに履歴だけを読みます。
2. ボタンを押すと、そのとき出ていたお題を覚え、すぐに `#camera-input` を押したことにします（`el.input.click()`）。間にはさむ画面はありません。`#camera-input` は `team.html` の `<input type="file" accept="image/*" capture="environment" hidden>` です。**カメラを開くかどうかはブラウザまかせで、`getUserMedia` も、ブラウザの種類（`userAgent`）を見る処理もありません。**
3. `handleFile`：前の演出を止め、前のひとことを消し、ボタンを止め、設定と判定モデルを（まだなら）読み、画像を読み、縮小、判定、点数の計算をします。**ここで消すのはひとことだけで、前の写真と点数は残ります。**
4. 顔がなければ `hideResult` で結果を隠して終わります。送りません。設定や画像の読み込みなどに失敗したときも、結果を隠して知らせを出します。判定モデルを読めなかったときだけは、前の結果が残ります。
5. `showResult`：写真を出し、結果の場所を画面の上に合わせて動かし、点数の発表を始めます。終わりは待ちません。続けて、新しい写真を `outbox` に足します。
6. `trySend`：`outbox` にある写真を、新しい順に全部送ります。全部送れると「おくったよ！ つぎも とってね。」を出します。残ると「もういちど おくる」と「おくれなかったよ。…」を出し、2枚以上なら枚数も付けます。送信に時間の上限はありません。閉じている（409、`code: "closed"`）か URL が使えない（404）ときは、その知らせを出します。
7. `finishShot`：送れた1枚ごとに、発表の終わりを待ってから、返った記録と手元の画像で履歴の先頭に足し、次のお題に変えます。
8. `askComment`：同時にひとことを頼み、`finishShot` のあとに出します。`shownShot` がその写真のままのときだけ結果の下に出し、履歴にはいつも足します。結果の下に出すときは、送れた知らせを消して場所をゆずります。

- 送っている間は、撮影ボタンを押せません。サーバーの返事が遅くなると、次を撮れるまでの時間もそのまま延びます。
- 送り終わるとボタンが戻るので、演出の途中でも次を撮れます。次の写真を選ぶと、前の演出は止まります。
- `shownShot`（いま結果に出ている写真）は、`outbox` に足した `{ payload, revealed }` と同じものです。次の写真を選ぶと `shownShot` は `null` になります。
- お題、履歴、ひとことの処理は `safely` などで囲み、失敗しても撮影と送信を続けます。
- 送れなかった写真は、次の写真を撮っても残ります。くわしくは下の「送れなかった写真の列」にあります。
- 固定の文「しあわせそうな かおを とってね！」が `team.html` の見出しの下にあります。
- 設定はページを開いたときに読みます。失敗したら次の撮影のときに読み直します。
- `phase` は `open`、`closed`（閉じている）、`gone`（URL が使えない）の3つです。`setPhase` が、撮影ボタン、お題の札、送り直しのボタンを出す・隠すを決めます。閉じている間は、`watchReopen` が10秒ごとに聞きます。
- `#message` は `say` が1つの文で上書きする場所です。準備、送信、閉じた知らせが次々に入るので、**出し続けたい案内を入れると消えます。** 別の要素が要ります。
- 古い `team.html` にない要素（`#session-name` など）は、なくても動くように書いてあります。新しい要素も同じ扱いにします。

## 送れなかった写真の列

`public/js/outbox.js` の `createOutbox(send)` です。画面の要素に触らず、`{ size, add, flush }` を返します。

- `flush` は、足した順の逆（新しい順）に1枚ずつ送り、送れた写真だけを列から外して、残った枚数を返します。1枚送れるごとに `onSent`、失敗するごとに `onError` を呼びます。
- 通信そのものができないとき（`fetch` の `TypeError`）は、残りを試さずにやめます。セッションが閉じている（409）ときと、URL が使えない（404）ときも、同じくやめます。ほかの理由で断られた写真は残し、ほかの写真は続けて送ります。
- 送り直すきっかけは、次の写真の点数が出たときと「もういちど おくる」だけです。自動の送り直しはありません。
- メモリにだけあり、枚数の上限はありません。ページを開き直すと消えます（「ページを よみこみなおす」も同じ）。

## QR ページとページの足し方

`public/qr.html` は `<body class="qr-page">` に、セッションの名前（`#session-name`）、見出し「チームの QR コード」、1行の案内（`.lead`）、説明ページへのリンク「あそびかたを みる」（別のタブで開く）、知らせ（`#qr-message`）、QR の一覧（`#qr-list`）、中央端末の URL（`.board-link` の中の `#board-url`）を置いただけのページです。読むのは `app.css` と `qr.js` だけです。

- QR の一覧と中央端末の URL は `qr.js` が `GET /api/e/:key/qr` の返事で埋めます。QR の下のリンクは、行き先も見える文字も `items[].url` をそのまま使うので、URL にクエリ文字列が付くと、画面と印刷の文字も長くなります。HTML に直接書いたリンクは、`qr.js` や API が失敗しても残ります。
- QR の一覧は、幅 240px 以上の札を並べる格子です。`.qr-page` だけの指定と、印刷用の指定はありません。
- `public/howto.html`（`/asobikata`）は、見た目も絵も1つの HTML に入れたページです。JS と外の部品は使いません。
- どのページも、検索に出さない指定（`noindex, nofollow`）と、開いた先に URL の鍵を渡さない指定（`no-referrer`）を持ちます。

HTML を1つ足すときに、HTML が運ばれる範囲は次のとおりです。

| 場所 | HTML の扱い |
|---|---|
| `server/app.js` | ファイルごとに経路を書く。書かなければ 404 |
| `scripts/build-lambda.js` | `public/` のすぐ下の `*.html` を全部写す。直さなくてよい。下のフォルダの HTML と、画像などは写さない |
| `scripts/build-mock.js` | `team.html`、`board.html`、`qr.html` は `buildHtml` で、`howto.html` はそのまま写す。名前で決め打ちなので、足さなければモックに入らない（`kanri.html` と `kanri.js` は入れていない） |
| 部品の S3（`deploy-aws.yml`） | `public/js`、`public/css` と face-api だけ。HTML は置かない |

**`build-mock.js` の `buildHtml` は、JS のない HTML では止まります。** `href="/static/css/`、`src="/static/js/`、`</head>`、`<script type="module"` の4つが、どの HTML にもあることを求めるためです。JS のない `howto.html` は、そのため `buildHtml` を通していません。また、`href="/…"` のようなページへのリンクは、`qr.html` の `/asobikata` だけを `./howto.html` に書きかえます。ほかのリンクを足すと GitHub Pages のモックでは切れるので、`build-mock.js` も直します。

## 管理の画面と URL

`public/kanri.html` は鍵の入力欄だけを持ち、`public/js/kanri.js` が一覧を作ります。大人だけが使うので、文に漢字を使います。

- 鍵は `x-admin-key` ヘッダーで送り、一覧を読めたら localStorage（`happiness-photo-admin-key`）に覚えます。404 なら消して聞き直します。
- `adminKeyFrom`（`kanri-key.js`）は、貼られた文字に `/e/<鍵>` があれば、その中の鍵だけを取り出します。`/`、`?`、`#` で切るので、クエリ文字列が付いていてもかまいません。
- `run` が操作を1つずつ動かし、終わるまで全部のボタンを止めます。閉じるときと URL を作り直すときは確認を出します。

URL を作る所と使う所です。

| 場所 | URL | 使い道 |
|---|---|---|
| `server/app.js` の `toAdminSession` | `qrUrl`（`…/e/<鍵>/qr`）、`boardUrl`（`…/e/<鍵>/board`） | 管理の API の、セッションを返すすべての返事に入る |
| `server/app.js` の `/api/e/:key/qr` | `items[].url`（`…/e/<鍵>/team/<番号>`）、`items[].qr`（同じ `url` の QR）、`boardUrl` | QR ページ |
| `kanri.js` の `createItem` | `qrUrl`、`boardUrl` | 「QR を開く」「中央端末」のリンク（新しいタブ） |
| `kanri.js` の `copyUrl` | `qrUrl` | 「URL をコピー」。コピーできないときは `prompt` で見せる |
| `qr.js` の `start` | `items[].url`、`items[].qr`、`boardUrl` | QR の画像と、そのまま見せるリンク |
| `build-mock.js` | `team.html?team=<番号>`、`board.html` | モックの QR。サーバーとは別に自分で作る |

- 「URL をコピー」が渡すのは **QR ページ** の URL で、撮影ページの URL ではありません。撮影ページへは、QR ページの QR かリンクから入ります。
- `toAdminSession` の `qrUrl` を変えると、コピーだけでなく「QR を開く」と、`qrUrl` の終わりを見ているテストも変わります。`copyUrl` の中だけで足せば、コピーする文字だけが変わります。
- 中央端末のタブレットには、「中央端末」で開いたページの URL を送る決まりです（`kanri.html` の案内、`README.md`、`infra/README.md`）。この URL は `boardUrl` です。
- `team.js`、`board.js`、`qr.js` の `match` は `location.pathname` だけを見るので、クエリ文字列は影響しません。サーバーの経路も、クエリ文字列を見ません（見るのは `GET /photos` の `after` だけ）。

## 履歴の読み方

`public/js/history.js` の動きです。

- 一覧（`GET /photos?after=0`）を読むのは、ページを開いたときの1回です。失敗していたときだけ、次に送れたあとで読み直します。ほかのスマホで撮った写真は、開き直すまで出ません。
- `merge` は自分のチームだけを残し、同じ番号は1枚にします。手元の記録の値がサーバーの値より優先です。
- `render` は、まだ出していない番号を足し、ひとことがまだ出ていない1枚にはひとことも足します。あとからできたひとことは `update` で足します。**ひとことのほかの文字は、一度出したら書きかえません。**
- 1枚に出すのは、写真、点数、あればお題とひとことです。押すと、同じ要素のまま画面いっぱいに広がります。
- 撮ったばかりの写真は、手元の画像を使い、サーバーに読みに行きません。
- 並べた写真を外す、または空に戻す処理はありません（`createHistoryList` も `createHistory` も足すだけ）。

## 中央端末の受け取り方

`public/js/board.js` の動きです。

- 3秒ごとに `GET /photos?after=` を呼びます。最初は `after=0` で、あとは `lastId`（ひとことを待つ写真があれば、その1つ前）です。
- はじめて見る番号だけを `board-feed.js` に渡します。最初の1回は一覧に並べるだけで、2回目からは1枚ずつ大きく出します。
- 画面の状態は `lastId`、`count`、`isLoaded`、`isClosed`、`known`、`captions`、`waiter` と、`board-feed.js` の中の `queue`、`isFirst` です。**写真に関わるものは増えるだけで、途中で空に戻す処理はありません。** 一覧を空にしても、`queue` に残った写真と大きく出している最中の写真は、あとから一覧に足されます。
- 設定（`config`）を読むのは、うまく読めるまでの最初だけです。途中で変わるものは、`photos` の返事に入れないと届きません。セッションの名前と状態（`session`）は、`photos` の返事で毎回受け取ります。

## 置き場の約束

`server/store.js`（手元）と `server/aws-store.js`（AWS）は、`listSessions`、`createSession`、`getSession`、`setSessionStatus`、`renewSessionSecret`、`photosOf` を持ちます。`photosOf(番号)` が返す写真の置き場は、`add`、`list`、`get`、`readImage`、`claimComment`、`setComment` の6つを持ちます。写真の記録で書きかえるのは、ひとことに関わる3つの項目だけです。写真もセッションも、削除はありません。

| DynamoDB の項目 | 形 |
|---|---|
| セッション | `pk="session"`、`sk`（番号）、`name`、`secret`、`status`（`open` か `closed`）、`createdAt`（セッション1にはない）、`closedAt`（閉じているときだけ） |
| 数え上げ | `pk="counter#<セッションの番号>"`、`sk=0`、`n`（最後の番号） |
| 写真の記録 | `pk="photo#<セッションの番号>"`、`sk`（番号）、`team`、`score`、`file`（`photos/<UUID>.jpg`）、`createdAt`、`topic`（あるときだけ）、`commentRequestedAt`（頼んだ印）、`comment`、`topicClear`（真のときだけ） |

- セッション1だけは、前からある `pk="counter"` と `pk="photo"` を使います（`pksOf`）。
- セッション1の記録は、管理の画面で最初に一覧を開いたとき（またはセッションを作ったとき）に作ります。それまで、セッション1の URL はありません。
- `add` は、閉じていれば `SessionClosedError` を投げます。`isClosedFailure` は、トランザクションの3番目の理由かどうかで、番号の取り合いと見分けます。並びを変えるときは `OPEN_CONDITION_INDEX` も直します。
- `add` の終わりに番号が決まります。`add` の前には番号がありません。
- 表の `pk` は文字列、`sk` は**数値**です。新しい種類の項目も、この形に合わせれば表を作り直さずに置けます。索引（GSI）はありません。
- **数え上げの項目は、写真を足すたびに `Put` で `{ pk, sk, n }` だけに置きかわります。** ほかの値を同じ項目に置くと、次の写真で消えます。
- 記録を書くのは `claimNumber` の中の決め打ちの一覧です。`add` に項目を足しても、ここに足さなければ保存されません（`store.js` も `add` の中の一覧）。
- 2つの置き場の `list` は `after` のほかを見ません。`team` での絞りこみはありません。セッションは `photosOf` で分かれています。
- `toRecord` は決まった項目だけを取り出します。表に項目を足しても、ここに足さなければ画面に届きません。
- `claimComment` は、印がないときだけ付けられます。AI が失敗しても印は残るので、頼み直しはできません。
- 手元の記録は `data/photos.json` の配列で、画像は `data/photos/<番号>.jpg` です。2つ目からのセッションは `data/sessions/<番号>/` の下に同じ形で置き、セッションの一覧は `data/sessions.json` です。外に返すときは印だけを外し、ほかの項目はそのまま返します。書き込みは、全部のセッションを通して `serial` で1件ずつ行います。

## Lambda の荷物

`scripts/build-lambda.js` は `server/`、`config/`、`public/*.html`、`package.json`、`package-lock.json` を `.lambda-build/` に写し、`npm ci --omit=dev --ignore-scripts` をして、face-api を消します。`server/` に足したファイルは、そのまま入ります。画面の JS と CSS は入りません。

## 設定ファイルの読み方

| ファイル | 読むとき | サーバーの確かめ | 画面の確かめ |
|---|---|---|---|
| `teams.json` | 撮影ページ、`config`、写真の受付、`qr` の要求のたび | 配列で、`id` が整数、`name` が文字 | 配列であること |
| `glow.json` | `config` の要求のたび | `tiers` が配列であること。中の項目は見ない | 配列であること |
| `topics.json` | `config` の要求のたび | 配列であること。40文字をこえるなど、使えないお題だけを外す | 配列でなければ、お題なし |

- 読む処理は `server/app.js` の `loadTeams`、`loadGlow`、`loadTopics` で、共通の `readJson` を使います。起動のときには読みません。
- `teams.json` か `glow.json` が読めない、または形が違うと、その要求だけが 500 になり、撮影ページは点数を出すところまで進めません。`topics.json` だけは、読めなくてもログに書いて空の一覧で続けます。
- 手元では保存と再読み込みで反映されます。本番では配り直しが必要です。
- `config/` はフォルダごと Lambda の荷物に入ります。モックは `build-mock.js` が3つのファイルを名前で読み、`mock-config.js` に埋め込みます。

## 光る処理

### 流れ

```mermaid
flowchart LR
  conf["config/glow.json"] --> route["GET config"]
  route --> pick["glow.js pickTier"]
  score["点数"] --> pick
  pick --> reveal["effects.js reveal"]
  reveal --> count["ひとけたずつの発表"]
  count --> glow["枠の光と段階の名前"]
  count --> deco["はじける星、ハートと星、花火"]
```

文字での説明：段階の表はサーバーから画面に渡ります。`pickTier` が点数から段階を選びます。`reveal` が点数をひとけたずつ発表し、決まった瞬間に `onReveal` を呼びます。画面はそこで枠に `glow-level-N` と `--glow-color` を付け、段階の名前を出します。同時に飾りが始まります。

### 段階

| 点数 | 名前 | 色 | level | 枠の光 | 飾り |
|---|---|---|---|---|---|
| 0〜39 | ほんのり | `#ffc9a3` | 0 | 弱い影、4秒の周期 | なし |
| 40〜69 | ふんわり | `#ffd76e` | 1 | 影、3秒の周期 | ハートと星 14個、4秒 |
| 70〜89 | きらきら | `#ffb300` | 2 | 強い影、2秒の周期 | ハートと星 36個、4.5秒 |
| 90〜100 | まぶしい | `#ff4fa3` | 3 | 二重の影と、回る虹色の枠 | 夜空と花火 10発まで、4.8秒 |

### 今の演出の進み方

- 写真は最初から見えています。点数が決まるまでは少し暗く（`glow-wait`）、段階の名前の場所に途中の一文が出ます。はじめは「なんてん かな？」、一の位が決まると「？5てん！ まえの かずは…？」です（`effects.js` の `reveal`。数字は一の位。両方の画面で同じ）。
- 2つの数字が回り、発表の 55% のところで一の位が、最後に前の数字が止まります。決まるまで、回る数字から点数は分かりません。
- 発表は撮影ページで 3.4秒、中央端末では大きく出す時間の4割（最大 2.6秒）です。
- 決まった瞬間に、どの段階でも星が 0.9秒はじけます。光は出たまま続き、飾りは時間が来ると消えます。
- `reveal` は、点数が決まると解決する Promise を返します。撮影ページは、これを待ってから履歴に足し、お題を変えます。

### 画面ごとの違い

| 点 | 撮影ページ | 中央端末ページ |
|---|---|---|
| 演出する枠 | 1つを使い回す（`#result-frame`） | 新着1枚ごとに、画面いっぱいの層を作って消す |
| きっかけ | `showResult`。送信の前 | `showBig`。あとから届いた写真だけ |
| 長さ | `effects.js` の初期値 | 待ちの枚数で 6.5、5、3、1.5秒（0枚、1〜2枚、3〜9枚、10枚以上） |
| お題 | 札に、いまのお題を出す | 大きな表示と一覧に「おだい：…」を出す |
| 一覧 | 履歴。自分のチームだけ | `renderItem`。光は動かさない（`glow-still`） |
| 一覧の枚数 | 6枚ずつ | 届いた全部。上限はない |
| ひとこと | 点数の下の札。あとから足し、写真を縮める | 大きな表示にはじめから場所を取り、点数が決まってから出す。途中で届くと全部で8秒まで延ばす |

### 重なりの順と隠れ方

`effects.js` は、飾りの層を `host` の最後に足します。撮影ページの `host` は `body`、中央端末では大きな表示（`.board-show`）です。後ろから順に次のとおりです。

| 順 | 撮影ページ | 中央端末の大きな表示の中 |
|---|---|---|
| -1 | 夜空と花火（`.effect-night`） | 同じ |
| なし | 写真、見出し、履歴など | 写真 |
| 5 | はじける星、ハートと星（`.effect-front`） | 同じ |
| 6 | 点数、段階の名前、ひとこと、`.actions`（知らせ、お題の札、ボタン） | 文字の列（`.board-show-text`） |
| 40、50 | 押して広げた履歴の写真（50） | 大きな表示の全体が 40 |

- 中央端末の文字は飾りより手前です。チーム名とお題には暗い下地、ひとことには背景の色があります。点数と段階の名前には背景がありません。
- はじける星は点数の真ん中から四方へ画面の短い辺の最大45%（計算上の上限 315px）まで飛ぶので、同じ列のチーム名とお題の後ろを通りやすくなっています。花火（`widePlace`）とハート（`makeHearts`）は画面の横幅いっぱいに散らし、文字の場所をよけません。
- 知らせ（`.message`）は `.actions` の中の先頭にあり、結果を見ている間も隠れません。
- `.actions` は `position: sticky` で画面の下に残ります。中身は知らせ、お題の札、撮影ボタンと、出ているときは「もういちど おくる」「ページを よみこみなおす」です。
- 結果が出ている間は、知らせとお題の札を低くします。失敗の知らせのときは、お題の札を隠し、赤い枠を付けます。

### 変えるときに知っておくこと

- `effects.js` は両方の画面で共通です。`DECORATIONS` を変えると中央端末も変わります。`COUNT_MS` の初期値は、`countMs` を渡さない撮影ページだけに効きます。
- `test/effects.test.js` は、一の位が先に止まること、点数が4秒以内に決まること、飾りが5秒以内であること、点数の境目ごとの飾りの種類を確かめます。
- 花火の間隔は 0.4秒で、1秒に3回をこえないように決めています。
- 「動きを減らす」設定では、数字の回転も飾りも出しません。新しい動きも、CSS と JS の両方で同じ扱いにします。
- 重なりの順は、上の「重なりの順と隠れ方」にあります。
- 夜空の間は `body` に `is-night` が付き、文字が白くなります。明るい背景の部品を足すときは、`.message` のように文字の色を決めます。
- `.photo-frame` は `line-height: 0` です。`::before` は level 3 の虹色の枠が使い、`::after` は空いています。
- 押して広げた履歴の写真の重なりは 50 です。お題の札と撮影ボタン（`.actions`）は画面の下に残ります（`position: sticky`）。
- 結果の写真の高さは画面の 36% まで、ひとことが出ると 31%（高さ 640px 以下の画面では 20%）までです。お題の札とボタンと一緒に収めるための値です。
- `applyGlow` は同じ段階が続いても動きを始めからにします。
- `renderItem`、`photoUrl`、`teamName`、`tierOf` は `board.js` の中だけの関数で、ほかの画面からは使えません。`board.js` は読み込むだけで問い合わせを始めます。

## モックの作り方

`scripts/build-mock.js` は `public/` の HTML、CSS、JS を写し、次の3つで本物の API から切り離します。

- `JS_PATCHES`：`team.js`、`board.js`、`qr.js` の決まった行を置きかえます（画像の場所は `team.js` と `board.js` の両方）。元の文字が見つからないと止まります。頼っている行は次のとおりです。
  - `team.js`：`const FACE_API_URL = …`、`const MODEL_URL = …`、`const match = …`、``const apiBase = `/api/e/${key}`;``、``return `${apiBase}/photos/${photo.id}.jpg`;``
  - `board.js`：`const match = …`、`const apiBase = …`、`photoUrl` の同じ `return`
  - `qr.js`：`const match = …`、``fetch(`/api/e/${key}/qr` ``。どの `match` の行も、1文字でも変えるとモック作りが止まる。`apiBase` はないので、`qr.js` にほかの API の呼び出しを足すなら置きかえも足す
- HTML に `mock-config.js` と `mock-api.js` を足し、本物の JS より先に読みます。
- `config/` の3つのファイルと QR を `mock-config.js` に埋め込みます。

API の答え方の違いは [api-documentation.md](api-documentation.md) の「モックの API」にあります。

## 一緒に直す場所

| 変えること | 一緒に見る場所 |
|---|---|
| サーバーが作る URL の形（クエリ文字列を足すなど） | `server/app.js` の2か所、`kanri.js`、`qr.js`、`test/app.test.js`（87、266〜268、278〜279、457、500〜501行）、`test/lambda.test.js`（143、155行）。どれも URL の終わりまでを確かめている。457行の `keyOf` はほかの多くのテストが使う |
| 撮影ページに案内を足す | `team.html`（`#message` とは別の要素）、`team.js`、`app.css`。新しい JS を作るなら `build-mock.js` の一覧。`test/howto.test.js` がボタンの名前を、`README.md` の30分テストが知らせの文を書き写している |
| セッションの記録の項目や状態 | `server/sessions.js`、2つの置き場、`server/app.js` の `toAdminSession` と `toSessionView`、`kanri.js`、`team.js` と `board.js` の `applySession`、`test/helpers/aws-mocks.js` |
| `public/js/` にファイルを足す | `build-mock.js` の写すファイルの一覧（名前の決め打ち）。本番は `public/js` 全体を写すので不要 |
| 発表の途中の一文 | `effects.js` の `reveal`、`test/effects.test.js`（文の完全な一致を確かめている）。両方の画面に出る |
| ページ（HTML）を足す | `server/app.js` の経路、`build-mock.js`（上の「QR ページとページの足し方」）、`test/app.test.js`、`README.md` のページの表 |
| 光り方や撮り方を文で説明する | 説明ページ `howto.html` は、段階の名前と境目（`config/glow.json`）とボタンの名前（`team.html`）を書き写している。ずれると `test/howto.test.js` が失敗する。遊び方の流れの文は確かめていない |
| 撮影ページの知らせの文 | `team.js`。ボタンの文は `team.html`。ボタンの名前は知らせの文の中にも出てくる。`README.md` の30分テストの手順にも同じ文がある |
| `team.js`、`board.js` の URL や画像の場所の行 | `build-mock.js` の `JS_PATCHES`。画像の場所を新しいファイルに書くなら、置きかえも足す |
| `config` の返す中身 | `server/app.js`、`team.js` と `board.js` の `loadConfig`、`build-mock.js` の埋め込み、`mock-api.js` の `config`、`test/app.test.js` |
| 写真の記録の項目 | `server/app.js` の受付、`store.js` の `add`、`aws-store.js` の `add`・`claimNumber`・`toRecord`、`mock-api.js`、`test/aws-store.test.js` と `test/store.test.js`。画面は `board.js`、`history.js`、`comments.js`。前の記録には新しい項目がない |
| 記録を書きかえる処理 | 2つの置き場、`test/helpers/aws-mocks.js`（`UpdateCommand` は `SET` と、そのあとの `REMOVE` 1つだけ）、変わったことを画面に伝える方法（今はひとことだけ） |
| Lambda から新しい AWS のサービスを呼ぶ | `package.json` と `package-lock.json`、`server/lambda.js` の `createHandler`（クライアントを引数で受ける）、`infra/lib/app-stack.js` の権限と環境変数、`test/helpers/aws-mocks.js`、`test/lambda.test.js`、`infra/test/stacks.test.js` |
| Lambda の環境変数、メモリ、時間の上限 | `infra/lib/app-stack.js` と `infra/test/stacks.test.js`。環境変数は名前の一覧が完全に一致すること、時間は Lambda も API Gateway も 15秒であることを確かめている |
| 一覧の絞りこみ | `server/app.js`、2つの置き場、`mock-api.js`、`test/helpers/aws-mocks.js`（問い合わせは `pk = :pk AND sk > :after` の形だけを受け付け、`FilterExpression`、`Limit`、`ScanIndexForward` は効かない） |
| 置き場につなぎ口を足す | `store.js` と `aws-store.js` の両方、`server/app.js`、`mock-api.js`、`test/helpers/aws-mocks.js`（トランザクションは `Put` と `ConditionCheck` だけ。条件は `attribute_exists`、`attribute_not_exists`、`#x = :v`、`#x <> :v` を `AND` でつないだ形だけ） |
| `public/css/` にファイルを足す | HTML の読み込み。モックと本番はフォルダごと写す |
| 画像や音など、新しいフォルダを足す | `server/app.js` の配る場所、`deploy-aws.yml` の `aws s3 sync`、`build-mock.js` |
| 段階の数や境目 | `test/glow.test.js`、`test/effects.test.js`、`test/app.test.js`（4つであること）、`howto.html`、`README.md` |

## コードの書き方

- ES モジュール、2文字の字下げ、シングルクォート、セミコロンあり、camelCase です。
- フレームワークは使わず、画面の要素は `document.createElement` と `textContent` で作ります。
- ファイルの先頭に、役目と要件の番号を日本語で書きます。
- 子ども向けの文は、ひらがなを中心にして言葉の間を空けます。管理の画面だけは漢字を使います。
- AWS のクライアント、時刻、待ち時間は引数で渡し、テストで差し替えます。
- テストの名前は、要件の番号と日本語の文です。
