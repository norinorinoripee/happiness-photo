# コードの構造

## フォルダ

```text
public/            画面（HTML、css/、js/）
config/            チームの名前と光り方の段階
server/            Express のアプリ、2つの入口、2つの置き場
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
| 画面 | `public/team.html`、`board.html`、`qr.html` |
| 見た目 | `public/css/app.css`（全体）、`public/css/glow.css`（光る演出）、`mock/mock.css` |
| 画面の動き | `public/js/team.js`、`board.js`、`qr.js` |
| 画面の部品（テストからも使う） | `public/js/glow.js`、`scoring.js`、`effects.js`、`board-feed.js` |
| 入口 | `server/index.js`、`server/lambda.js` |
| 経路と入力の確かめ | `server/app.js` |
| 置き場 | `server/store.js`、`server/aws-store.js` |
| 設定 | `config/*.json`、`infra/config.js`、`infra/cdk.json`、`.env.example` |
| 構成 | `infra/bin/app.js`、`infra/lib/*.js`、`infra/bootstrap/*` |
| ビルド | `scripts/build-mock.js`、`scripts/build-lambda.js` |

## 撮影ページの流れ

`public/js/team.js` の順番です。

1. `start`：URL から鍵とチームを決め、`loadConfig` で設定を読み、撮影ボタンを使えるようにしてから、判定モデルを読みます。
2. ボタンを押すと、すぐにカメラ（ファイル選択）が開きます。間にはさむ画面はありません。
3. `handleFile`：前の演出を止め、ボタンを止め、縮小、判定、点数の計算をします。
4. 顔がなければ `hideResult` で結果を隠して終わります。送りません。
5. `showResult`：写真を出し、結果の場所へ画面を動かし、演出を始めます。終わりは待ちません。
6. `trySend`：続けて送ります。成功すると `pending` を空にし、返った記録は捨てます。失敗すると「もう一度 おくる」を出します。

- 送り終わるとボタンが戻るので、演出の途中でも次を撮れます。次の写真を選ぶと、前の演出は止まります。
- 持っている写真は、いま出している1枚と、送れなかった1枚だけです。ページを開き直すと、どちらも消えます。
- 固定の文「しあわせそうな かおを とってね！」が `team.html` の見出しの下にあります。
- 設定はページを開いたときに読みます。失敗したら次の撮影のときに読み直します。

## 設定ファイルの読み方

| ファイル | 読むとき | サーバーの確かめ | 画面の確かめ |
|---|---|---|---|
| `teams.json` | 撮影ページ、`config`、写真の受付、`qr` の要求のたび | 配列で、`id` が整数、`name` が文字 | 配列であること |
| `glow.json` | `config` の要求のたび | `tiers` が配列であること。中の項目は見ない | 配列であること |

- 読む処理は `server/app.js` の `loadTeams` と `loadGlow` で、共通の `readJson` を使います。起動のときには読みません。
- 読めない、または形が違うと、その要求だけが 500 になります。`config` は1つのファイルが壊れても全体が 500 になり、撮影ページは点数を出すところまで進めません。
- 手元では保存と再読み込みで反映されます。本番では配り直しが必要です。
- `config/` はフォルダごと Lambda の荷物に入ります。モックは `build-mock.js` が2つのファイルを名前で読み、`mock-config.js` に埋め込みます。

## 光る処理

### 流れ

```mermaid
flowchart LR
  conf["config/glow.json"] --> route["GET config"]
  route --> pick["glow.js pickTier"]
  score["点数"] --> pick
  pick --> reveal["effects.js reveal"]
  reveal --> count["数え上げ"]
  count --> glow["枠の光と段階の名前"]
  count --> deco["ハートと星、花火"]
```

文字での説明：段階の表はサーバーから画面に渡ります。`pickTier` が点数から段階を選びます。`reveal` が点数を数え上げ、止まった瞬間に `onReveal` を呼びます。画面はそこで枠に `glow-level-N` と `--glow-color` を付け、段階の名前を出します。同時に飾りが始まります。

### 段階

| 点数 | 名前 | 色 | level | 枠の光 | 飾り |
|---|---|---|---|---|---|
| 0〜39 | ほんのり | `#ffc9a3` | 0 | 弱い影、4秒の周期 | なし |
| 40〜69 | ふんわり | `#ffd76e` | 1 | 影、3秒の周期 | ハートと星 14個、4秒 |
| 70〜89 | きらきら | `#ffb300` | 2 | 強い影、2秒の周期 | ハートと星 36個、4.5秒 |
| 90〜100 | まぶしい | `#ff4fa3` | 3 | 二重の影と、回る虹色の枠 | 夜空と花火 10発まで、4.8秒 |

### 今の演出の進み方

- 写真は最初から見えています。点数が決まるまでは少し暗く（`glow-wait`）、段階の名前は空です。
- 数え上げは 0 から始まり、撮影ページで 1.4秒、中央端末では最大 0.7秒です。止まると数字が一度はねます。
- 光は出たまま続き、飾りは時間が来ると消えます。
- 演出の前に「ため」を作る段はありません。`reveal` の時間は `countMs` と `decorationMs` で変えられます。
- `reveal` は終わりを知らせません。終わりのあとに何かをするには、足す必要があります。

### 画面ごとの違い

| 点 | 撮影ページ | 中央端末ページ |
|---|---|---|
| 演出する枠 | 1つを使い回す（`#result-frame`） | 新着1枚ごとに、画面いっぱいの層を作って消す |
| きっかけ | `showResult`。送信の前 | `showBig`。あとから届いた写真だけ |
| 長さ | `effects.js` の初期値 | 待ちの枚数で 1.5〜4.5秒 |
| 一覧 | なし | `renderItem`。光は動かさない（`glow-still`） |
| 一覧の枚数 | — | 届いた全部。上限はない |

### 変えるときに知っておくこと

- `effects.js` は両方の画面で共通です。`DECORATIONS` を変えると中央端末も変わります。`COUNT_MS` の初期値は、`countMs` を渡さない撮影ページだけに効きます。
- `test/effects.test.js` は、数え上げが2秒以内に終わること、飾りが5秒以内であること、点数の境目ごとの飾りの種類を確かめます。
- 花火の間隔は 0.4秒で、1秒に3回をこえないように決めています。
- 「動きを減らす」設定では、数え上げも飾りも出しません。新しい動きも、CSS と JS の両方で同じ扱いにします。
- 重なりは、夜空が -1、ハートと星が 5、撮影ページの点数・メッセージ・ボタンが 6、中央端末の大きな表示が 40 です。`position: relative` のない要素は、ハートと星の後ろになります。
- 夜空の間は `body` に `is-night` が付き、文字が白くなります。明るい背景の部品を足すときは、`.message` のように文字の色を決めます。
- `.photo-frame` は `line-height: 0` です。`::before` は level 3 の虹色の枠が使い、`::after` は空いています。
- `applyGlow` は同じ段階が続いても動きを始めからにします。
- `renderItem`、`photoUrl`、`teamName`、`tierOf` は `board.js` の中だけの関数で、ほかの画面からは使えません。`board.js` は読み込むだけで問い合わせを始めます。

## モックの作り方

`scripts/build-mock.js` は `public/` の HTML、CSS、JS を写し、次の3つで本物の API から切り離します。

- `JS_PATCHES`：`team.js`、`board.js`、`qr.js` の決まった行を置きかえます。元の文字が見つからないと止まります。
- HTML に `mock-config.js` と `mock-api.js` を足し、本物の JS より先に読みます。
- `config/` の2つのファイルと QR を `mock-config.js` に埋め込みます。

API の答え方の違いは [api-documentation.md](api-documentation.md) の「モックの API」にあります。

## 一緒に直す場所

| 変えること | 一緒に見る場所 |
|---|---|
| `public/js/` にファイルを足す | `build-mock.js` の写すファイルの一覧（名前の決め打ち）。本番は `public/js` 全体を写すので不要 |
| `team.js`、`board.js` の URL や画像の場所の行 | `build-mock.js` の `JS_PATCHES`。画像の場所を `team.js` や新しいファイルに書くなら、置きかえも足す |
| `config` の返す中身 | `server/app.js`、`team.js` と `board.js` の `loadConfig`、`build-mock.js` の埋め込み、`mock-api.js` の `config`、`test/app.test.js` |
| 写真の記録の項目 | `server/app.js` の受付、`store.js` の `add`、`aws-store.js` の `add`・`claimNumber`・`toRecord`、`mock-api.js`、`test/aws-store.test.js`（項目の完全な一致を確かめている）。前の記録には新しい項目がない |
| 一覧の絞りこみ | `server/app.js`、2つの置き場、`mock-api.js`、`test/helpers/aws-mocks.js`（決まった問い合わせの形だけを受け付け、`FilterExpression` は効かない） |
| `public/css/` にファイルを足す | HTML の読み込み。モックと本番はフォルダごと写す |
| 画像や音など、新しいフォルダを足す | `server/app.js` の配る場所、`deploy-aws.yml` の `aws s3 sync`、`build-mock.js` |
| 段階の数や境目 | `test/glow.test.js`、`test/effects.test.js`、`test/app.test.js`（4つであること）、`README.md` |

## コードの書き方

- ES モジュール、2文字の字下げ、シングルクォート、セミコロンあり、camelCase です。
- フレームワークは使わず、画面の要素は `document.createElement` と `textContent` で作ります。
- ファイルの先頭に、役目と要件の番号を日本語で書きます。
- 子ども向けの文は、ひらがなを中心にして言葉の間を空けます。
- AWS のクライアント、時刻、待ち時間は引数で渡し、テストで差し替えます。
- テストの名前は、要件の番号と日本語の文です。
