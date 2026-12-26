# API

定義はすべて `server/app.js` にあります。`:key` はイベントの鍵です。鍵が要る経路で鍵が違うときは、ページも API も 404 と「見つかりません」を返します。

## ページ

| メソッドとパス | 返すもの |
|---|---|
| `GET /e/:key/team/:team` | 撮影ページ。`teams.json` にない番号は 404 |
| `GET /e/:key/board` | 中央端末ページ |
| `GET /e/:key/qr` | QR ページ |
| `GET /asobikata` | 説明ページ（`howto.html`）。鍵なし |

どれも `sendPage(ファイル名)` で返し、`Cache-Control: no-store` です。

- `sendPage` は `public/` の決まった1つの HTML をそのまま返すだけで、鍵を見ません。鍵を確かめるのは、経路ごとに手前に付けた `requireKey` です（API は `/api/e/:key` のルーター全体に付けています）。
- **鍵なしで開けるページは `/asobikata` だけです。** ほかに鍵なしで開けるのは、画面の部品（`/static/*`、`/vendor/face-api/*`）と `/api/healthz` だけです。`/` を含む、決めていないパスはすべて 404 です。
- `requireKey` を付けずに `sendPage` の経路を足せば、鍵なしのページになります（`/asobikata` がこの形）。経路は、最後にある 404 の処理より前に書きます。
- `public/` をまるごと配る設定はありません。HTML を置いただけでは開けず、経路が要ります。

## REST API

| メソッドとパス | 入力 | 成功したとき | 使う画面 |
|---|---|---|---|
| `GET /api/e/:key/config` | なし | 200 `{ teams, tiers, topics, comments }` | 撮影、中央端末 |
| `POST /api/e/:key/photos` | JSON `{ team, score, image, topic? }` | 201 `{ photo }` | 撮影 |
| `GET /api/e/:key/photos?after=<番号>` | `after` は 0 以上の整数。なければ 0 | 200 `{ photos }`。番号の小さい順 | 中央端末、撮影（履歴） |
| `GET /api/e/:key/photos/:id.jpg` | 番号 | 200 JPEG、`private, no-store` | 中央端末、撮影（履歴） |
| `POST /api/e/:key/photos/:id/comment` | 番号。本文はなし | 200 `{ photo }`、`no-store` | 撮影（ひとこと） |
| `GET /api/e/:key/qr` | なし | 200 `{ items, boardUrl }` | QR |
| `GET /api/healthz` | なし（鍵もいらない） | 200 `{"ok":true}` | 配ったあとの確かめ。Lambda のときだけある |

どれもイベントの鍵だけで使えます。チームごとの権限はありません。

### 一覧の範囲

- `GET /photos?after=` は**全チーム分**を返します。絞りこめるのは番号だけで、`team` や件数の指定はありません（余分な問い合わせの項目は無視します）。
- `after` を付けないと、最初からの全部を1回で返します。置き場の `list` も `after` しか受け取りません。
- 自チームの写真だけを出す履歴は、返った記録の `team` で画面が絞っています。
- **`after` は番号だけを見ます。** 記録の中身があとから変わっても、番号が同じなら返りません。中央端末は、ひとことを待つ写真があるときだけ、その番号の1つ前まで `after` を戻します（`createCommentWaiter`）。
- 1件だけの記録を JSON で返す GET はありません。記録を直すのは、ひとことを足す経路だけです。消す経路はありません。
- 返事は `{ photos }` だけです。3つの使い手（中央端末の `poll`、撮影ページの `fetchPhotos`、モック）は `photos` だけを取り出すので、**返事に別の項目を足しても、開いたままの古い画面は無視して動きます。** 逆に、新しい JS が古い API と話すと、その項目はありません。
- **番号はイベント全体で1つの連番で、戻らないことが前提です。** 中央端末は `lastId` を大きい方にだけ進め、番号で「もう見た写真」を覚えます。履歴も番号で1枚にまとめます。番号を途中で1に戻すと、開いたままの画面には新しい写真が出ません。
- 記録に画像は入りません。画像は1枚ごとに `/photos/:id.jpg` を求めます。

### 設定の範囲

`GET /config` が返すのは `teams`、`tiers`、`topics`、`comments` の4つだけです。`comments` は、ひとことの機能が動いているかの真偽で、手元のサーバーでは `false` です。`topics` は使えるお題だけの配列で、読めないときは空です。`glow.json` は `tiers` だけが渡り、ほかの項目を足しても画面には届きません。返事は `no-store` です。

### 形

- `teams[]`：`{ id, name }`
- `tiers[]`：`{ min, label, color, level }`。サーバーは配列であることだけを確かめます
- `photo`：`{ id, team, score, file, createdAt, topic?, comment?, topicClear? }`。`topic` はお題があるとき、`comment` はひとことができたとき、`topicClear` はお題ができていたとき（`true` だけ）に入ります。光り方の段階は入りません
- `items[]`：`{ team, name, url, qr }`。`qr` は PNG の data URL です

### 写真を送るときの確かめ

- `team` は `teams.json` にある番号
- `score` は 0〜100 の整数
- `topic` はなくてもよい。あるなら、1〜40文字で、制御文字がなく、空白だけではない文字列。`topics.json` にあるかどうかは確かめない
- `image` は `data:image/jpeg;base64,` で始まり、中身の先頭も JPEG
- 画像は 4MB まで、JSON 全体は 5.8MB まで
- 知らない項目は断らず、捨てます。保存するのは `team`、`score`、`topic`、画像だけです

### ひとことを頼むとき

- 番号の写真がなければ 404 です。
- 次のどれかなら、AI を呼ばずに今の記録を 200 で返します：機能が止まっている、もうひとことがある、送ってから10分をすぎた、もう頼んでいる。
- AI が失敗しても 200 で、ひとことなしの記録を返します。理由はログだけに出ます（AWS のエラーの文、お題、ひとことは出しません）。
- ひとことは60文字まで、改行は空白に直します。長すぎる返事や形の違う返事は使いません。

### 失敗したとき

| 状態 | 中身 |
|---|---|
| 400 | `{ error }`。入力の誤り、大きすぎる画像 |
| 404 | 文字の「見つかりません」 |
| 500 | `{ error }`。くわしい理由はログにだけ書き、パスの鍵は伏せる |

本番では、流量の上限（1秒 20件、一時的に 40件）を超えると API Gateway がアプリより手前で断ります。`fetch` の失敗は、ほかの失敗と同じように扱います。中央端末の写真の `<img>` が断られたときに読み直す処理はありません（履歴にはあります）。

## 静的な部品

| パス | 手元で配る人 | 本番で配る人 |
|---|---|---|
| `/static/js/*`、`/static/css/*` | Express | CloudFront と部品の S3 |
| `/vendor/face-api/dist/*`、`/vendor/face-api/model/*` | Express | CloudFront と部品の S3 |

## 内部のつなぎ口

| つなぎ口 | 形 |
|---|---|
| `createApp` | `{ eventKey, dataDir, configDir, store, publicBaseUrl, healthCheck, commenter, logger, now }` を受け、Express のアプリを返す |
| 置き場 | `add({ team, score, image, topic? })`、`list({ after })`、`get(id)`、`readImage(record)`、`claimComment(id)`（印を付けられたら `true`、もう頼んでいるか記録がなければ `false`）、`setComment(id, { comment, topicClear })`（足したあとの記録。記録がなければエラー）。すべて非同期 |
| `createCommenter({ client, modelId, timeoutMs })` | `async ({ image, topic }) => ({ comment, topicClear, usage })`。Bedrock の Converse を使う。使えない返事や時間切れはエラー |
| `createHandler` | `{ ssm, ddb, s3, bedrock, env, logger, configDir }` を受け、Lambda のハンドラーを返す。AWS のクライアントはここで差し替える |
| `pickTier(score, tiers)` | 段階を1つ、なければ `null` |
| `createEffects()` | `{ reveal, stop }`。`reveal({ scoreEl, captionEl, score, level, onReveal, countMs, decorationMs, host })` は発表を始め、点数が決まると解決する Promise を返す（失敗にはならない）。`onReveal` は点数が決まった瞬間に1回呼ぶ |
| `decorationFor(level, { reduced })` | 飾りの `{ kind, count, durationMs }` |
| `digitsAt(score, elapsedMs, durationMs)` | 発表の途中の数字 `{ lead, ones, isOnesSet }` |
| `createTopicPicker(topics, random)` | `{ next, current }`。使い切るまで同じお題を出さない |
| `createHistoryList(team, pageSize)` | `{ merge, add, update, get, visible, hasMore, showMore }`。同じ番号は1枚にまとめ、手元の記録の値を優先する（手元にない項目はサーバーの値で補う）。`update` はひとことだけを足す |
| `createLoadQueue({ load, onFail, wait })` | `{ push }`。1つずつ順に読む |
| `createHistory({ listEl, moreButton, messageEl, team, fetchPhotos, photoUrl, colorOf })` | `{ load, add, update }` |
| `comments.js` | `commentParts(photo)`、`commentElements(tag, classPrefix, photo)`、`createCommentWaiter()`、`bigShowExtraMs(…)`。出す文、出す要素、中央端末の待ち方、大きな表示を延ばす長さ |
| `createOutbox(send)` | `{ size, add, flush }`。`flush({ onSent, onError })` は残った枚数を返す |
| `createBoardFeed({ show, add })` | `{ receive }`。最初の1回は並べるだけ、2回目からは1枚ずつ大きく出す |
| `happinessScore(faces)` | 0〜100 の整数、顔がなければ `null` |

## モックの API

`mock/mock-api.js` は `window.fetch` を差しかえ、`/api/e/<鍵>/` への要求にブラウザの中で答えます。写真は IndexedDB にだけ残ります。

| 要求 | 本物との違い |
|---|---|
| `GET config` | 作るときに埋め込んだ `teams`、`tiers`、`topics` と、`comments: true` を返す |
| `GET qr` | 作るときに埋め込んだ値を返す |
| `POST photos` | 写真を IndexedDB に足す。`team`、`score`、`image`、`createdAt` と、あれば `topic` を残す。`file` はない。返事には `image` を入れない |
| `POST photos/<番号>/comment` | AI は呼ばず、1.2秒待って見本の5つから選んで返す。`topicClear` は、お題のある奇数の番号だけ |
| `GET photos?after=` | 全チーム分を返す。`photos` で始まる GET はすべてこの答えになる。記録に `image`（data URL）が入っている |
| `GET photos/<番号>.jpg` | **画像は返らない。** `fetch` なら一覧の JSON が返り、`<img src>` は `fetch` を通らないので実在しない場所を読みに行く |

モックにあるのは上の要求だけです。ほかの経路や方法は 404 になるので、API を足すときは `mock-api.js` にも足します。IndexedDB は版が 1、置き場は `photos` の1つだけです。置き場を足すには版を上げ、もうある `photos` を作り直さないようにします。写真の記録に項目を足すだけなら、版は変えなくて済みます。

そのため `build-mock.js` は、`board.js` と `team.js` の画像の場所を `photo.image` に書きかえています。

モックは通信をしないので、通信を止めても `POST photos` は失敗しません。送信の失敗の画面を試すには、`fetch` の差しかえなど別の方法が要ります。
