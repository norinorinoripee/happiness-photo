# API

定義はすべて `server/app.js` にあります。`:key` はイベントの鍵です。鍵が違うときは、ページも API も 404 と「見つかりません」を返します。

## ページ

| メソッドとパス | 返すもの |
|---|---|
| `GET /e/:key/team/:team` | 撮影ページ。`teams.json` にない番号は 404 |
| `GET /e/:key/board` | 中央端末ページ |
| `GET /e/:key/qr` | QR ページ |

どれも `Cache-Control: no-store` です。

## REST API

| メソッドとパス | 入力 | 成功したとき | 使う画面 |
|---|---|---|---|
| `GET /api/e/:key/config` | なし | 200 `{ teams, tiers }` | 撮影、中央端末 |
| `POST /api/e/:key/photos` | JSON `{ team, score, image }` | 201 `{ photo }` | 撮影 |
| `GET /api/e/:key/photos?after=<番号>` | `after` は 0 以上の整数。なければ 0 | 200 `{ photos }`。番号の小さい順 | 中央端末 |
| `GET /api/e/:key/photos/:id.jpg` | 番号 | 200 JPEG、`private, no-store` | 中央端末 |
| `GET /api/e/:key/qr` | なし | 200 `{ items, boardUrl }` | QR |
| `GET /api/healthz` | なし（鍵もいらない） | 200 `{"ok":true}` | 配ったあとの確かめ。Lambda のときだけある |

どれもイベントの鍵だけで使えます。チームごとの権限はありません。

### 一覧の範囲

- `GET /photos?after=` は**全チーム分**を返します。絞りこめるのは番号だけで、`team` や件数の指定はありません（余分な問い合わせの項目は無視します）。
- `after` を付けないと、最初からの全部を1回で返します。置き場の `list` も `after` しか受け取りません。
- 自チームの写真を選ぶには、返った記録の `team` で画面が絞るか、API と2つの置き場を変える必要があります。
- 記録に画像は入りません。画像は1枚ごとに `/photos/:id.jpg` を求めます。

### 設定の範囲

`GET /config` が返すのは `teams` と `tiers` の2つだけです。`glow.json` は `tiers` だけが渡り、ほかの項目を足しても画面には届きません。返事は `no-store` です。

### 形

- `teams[]`：`{ id, name }`
- `tiers[]`：`{ min, label, color, level }`。サーバーは配列であることだけを確かめます
- `photo`：`{ id, team, score, file, createdAt }`。光り方の段階もお題も入りません
- `items[]`：`{ team, name, url, qr }`。`qr` は PNG の data URL です

### 写真を送るときの確かめ

- `team` は `teams.json` にある番号
- `score` は 0〜100 の整数
- `image` は `data:image/jpeg;base64,` で始まり、中身の先頭も JPEG
- 画像は 4MB まで、JSON 全体は 5.8MB まで
- 知らない項目は断らず、捨てます。保存するのは `team`、`score`、画像だけです

### 失敗したとき

| 状態 | 中身 |
|---|---|
| 400 | `{ error }`。入力の誤り、大きすぎる画像 |
| 404 | 文字の「見つかりません」 |
| 500 | `{ error }`。くわしい理由はログにだけ書き、パスの鍵は伏せる |

本番では、流量の上限（1秒 20件、一時的に 40件）を超えると API Gateway がアプリより手前で断ります。`fetch` の失敗は、ほかの失敗と同じように扱います。写真の `<img>` が断られたときに読み直す処理はありません。

## 静的な部品

| パス | 手元で配る人 | 本番で配る人 |
|---|---|---|
| `/static/js/*`、`/static/css/*` | Express | CloudFront と部品の S3 |
| `/vendor/face-api/dist/*`、`/vendor/face-api/model/*` | Express | CloudFront と部品の S3 |

## 内部のつなぎ口

| つなぎ口 | 形 |
|---|---|
| `createApp` | `{ eventKey, dataDir, configDir, store, publicBaseUrl, healthCheck }` を受け、Express のアプリを返す |
| 置き場 | `add({ team, score, image })`、`list({ after })`、`get(id)`、`readImage(record)`。すべて非同期 |
| `createHandler` | `{ ssm, ddb, s3, env, logger, configDir }` を受け、Lambda のハンドラーを返す |
| `pickTier(score, tiers)` | 段階を1つ、なければ `null` |
| `createEffects()` | `{ reveal, stop }`。`reveal({ scoreEl, score, level, onReveal, countMs, decorationMs, host })` は演出を始めてすぐ戻る。終わりの知らせはなく、`onReveal` は点数が止まった瞬間に1回呼ぶ |
| `decorationFor(level, { reduced })` | 飾りの `{ kind, count, durationMs }` |
| `countUpValue(score, elapsedMs, durationMs)` | 数え上げの途中の点数 |
| `createBoardFeed({ show, add })` | `{ receive }`。最初の1回は並べるだけ、2回目からは1枚ずつ大きく出す |
| `happinessScore(faces)` | 0〜100 の整数、顔がなければ `null` |

## モックの API

`mock/mock-api.js` は `window.fetch` を差しかえ、`/api/e/<鍵>/` への要求にブラウザの中で答えます。写真は IndexedDB にだけ残ります。

| 要求 | 本物との違い |
|---|---|
| `GET config` | 作るときに埋め込んだ `teams` と `tiers` を返す |
| `GET qr` | 作るときに埋め込んだ値を返す |
| `POST photos` | 写真を IndexedDB に足す。`team`、`score`、`image`、`createdAt` だけを残し、`file` はない |
| `GET photos?after=` | 全チーム分を返す。記録に `image`（data URL）が入っている |
| `GET photos/<番号>.jpg` | **画像は返らない。** `fetch` なら一覧の JSON が返り、`<img src>` は `fetch` を通らないので実在しない場所を読みに行く |

そのため `build-mock.js` は、`board.js` の画像の場所を `photo.image` に書きかえています。`team.js` には同じ書きかえがありません。
