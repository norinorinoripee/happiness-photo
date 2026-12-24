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

### 形

- `teams[]`：`{ id, name }`
- `tiers[]`：`{ min, label, color, level }`。サーバーは配列であることだけを確かめます
- `photo`：`{ id, team, score, file, createdAt }`。光り方の段階は入りません
- `items[]`：`{ team, name, url, qr }`。`qr` は PNG の data URL です

### 写真を送るときの確かめ

- `team` は `teams.json` にある番号
- `score` は 0〜100 の整数
- `image` は `data:image/jpeg;base64,` で始まり、中身の先頭も JPEG
- 画像は 4MB まで、JSON 全体は 5.8MB まで

### 失敗したとき

| 状態 | 中身 |
|---|---|
| 400 | `{ error }`。入力の誤り、大きすぎる画像 |
| 404 | 文字の「見つかりません」 |
| 500 | `{ error }`。くわしい理由はログにだけ書き、パスの鍵は伏せる |

本番では、流量の上限を超えると API Gateway がアプリより手前で断ります。画面の JS はこれを、ほかの失敗と同じように扱います。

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
| `happinessScore(faces)` | 0〜100 の整数、顔がなければ `null` |

## モックの API

`mock/mock-api.js` は `fetch` を横取りし、`config`、`qr`、`photos` を同じ形で返します。写真はそのブラウザの IndexedDB にだけ残ります。一覧の記録には `image` も入っていて、画像用の経路はありません。
