# コードの構造

## フォルダ

```text
public/            画面（HTML、css/、js/）
config/            チームの名前、光り方の段階、お題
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
| 画面の部品（テストからも使う） | `public/js/glow.js`、`scoring.js`、`effects.js`、`board-feed.js`、`topics.js`、`history.js`、`comments.js` |
| 入口 | `server/index.js`、`server/lambda.js` |
| 経路と入力の確かめ | `server/app.js` |
| 置き場 | `server/store.js`、`server/aws-store.js` |
| 外のサービスを呼ぶ | `server/commenter.js`（Bedrock） |
| 設定 | `config/*.json`、`infra/config.js`、`infra/cdk.json`、`.env.example` |
| 構成 | `infra/bin/app.js`、`infra/lib/*.js`、`infra/bootstrap/*` |
| ビルド | `scripts/build-mock.js`、`scripts/build-lambda.js` |

## 撮影ページの流れ

`public/js/team.js` の順番です。

1. `start`：URL から鍵とチームを決め、`loadConfig` で設定を読み、お題を出し、撮影ボタンを使えるようにしてから、判定モデルを読みます。最後に履歴を読みます。
2. ボタンを押すと、そのとき出ていたお題を覚え、すぐにカメラ（ファイル選択）が開きます。間にはさむ画面はありません。
3. `handleFile`：前の演出を止め、前のひとことを消し、ボタンを止め、設定と判定モデルを（まだなら）読み、画像を読み、縮小、判定、点数の計算をします。**ここで消すのはひとことだけで、前の写真と点数は残ります。**
4. 顔がなければ `hideResult` で結果を隠して終わります。送りません。`hideResult` を呼ぶのはここだけです。設定、モデル、画像の読み込みなどに失敗したときは、知らせを出して戻るだけなので、前の結果が画面に残ります。
5. `showResult`：写真を出し、結果の場所を画面の上に合わせて動かし、点数の発表を始めます。終わりは待ちません。続けて `pending` を新しい写真で置きかえ、「もう一度 おくる」を隠します。
6. `trySend`：`pending` の `{ team, score, image, topic? }` を送ります。成功すると `pending` を空にして「おくったよ！ …」を出します。失敗すると `pending` を残し、「もう一度 おくる」と「おくれなかったよ。…」を出します。送信に時間の上限はありません。
7. `finishShot`：送信が成功したあと、発表の終わりを待ってから、返った記録と手元の画像で履歴の先頭に足し、次のお題に変えます。
8. `askComment`：同時にひとことを頼み、`finishShot` のあとに出します。`shownShot` がその写真のままのときだけ結果の下に出し、履歴にはいつも足します。

- 送っている間は、撮影ボタンを押せません。サーバーの返事が遅くなると、次を撮れるまでの時間もそのまま延びます。
- 送り終わるとボタンが戻るので、演出の途中でも次を撮れます。次の写真を選ぶと、前の演出は止まります。
- `pending`（まだ送れていない写真）と `shownShot`（いま結果に出ている写真）は、同じ `{ payload, revealed }` を指します。次の写真を選ぶと `shownShot` は `null` になります。
- お題、履歴、ひとことの処理は `safely` などで囲み、失敗しても撮影と送信を続けます。
- **`pending` は1枚だけです。** 送れなかった写真があっても、次の写真の点数が出た時点で新しい写真に置きかわり、前の写真は消えます。一方、次の写真で顔が見つからない、または処理に失敗したときは、前の写真が残り、「もう一度 おくる」で送れます。メモリにだけあるので、ページを開き直すと消えます（「ページを よみこみなおす」も同じ）。
- 固定の文「しあわせそうな かおを とってね！」が `team.html` の見出しの下にあります。
- 設定はページを開いたときに読みます。失敗したら次の撮影のときに読み直します。

## 履歴の読み方

`public/js/history.js` の動きです。

- 一覧（`GET /photos?after=0`）を読むのは、ページを開いたときの1回です。失敗していたときだけ、次に送れたあとで読み直します。ほかのスマホで撮った写真は、開き直すまで出ません。
- `merge` は自分のチームだけを残し、同じ番号は1枚にします。手元の記録の値がサーバーの値より優先です。
- `render` は、まだ出していない番号を足し、ひとことがまだ出ていない1枚にはひとことも足します。あとからできたひとことは `update` で足します。**ひとことのほかの文字は、一度出したら書きかえません。**
- 1枚に出すのは、写真、点数、あればお題とひとことです。押すと、同じ要素のまま画面いっぱいに広がります。
- 撮ったばかりの写真は、手元の画像を使い、サーバーに読みに行きません。

## 置き場の約束

`server/store.js`（手元）と `server/aws-store.js`（AWS）は、`add`、`list`、`get`、`readImage`、`claimComment`、`setComment` の6つを持ちます。書きかえるのは、ひとことに関わる3つの項目だけです。削除はありません。

| DynamoDB の項目 | 形 |
|---|---|
| 数え上げ | `pk="counter"`、`sk=0`、`n`（最後の番号） |
| 写真の記録 | `pk="photo"`、`sk`（番号）、`team`、`score`、`file`（`photos/<UUID>.jpg`）、`createdAt`、`topic`（あるときだけ）、`commentRequestedAt`（頼んだ印）、`comment`、`topicClear`（真のときだけ） |

- `add` の終わりに番号が決まります。`add` の前には番号がありません。
- `toRecord` は決まった項目だけを取り出します。表に項目を足しても、ここに足さなければ画面に届きません。
- `claimComment` は、印がないときだけ付けられます。AI が失敗しても印は残るので、頼み直しはできません。
- 手元の記録は `data/photos.json` の配列で、画像は `data/photos/<番号>.jpg` です。外に返すときは印だけを外し、ほかの項目はそのまま返します。書き込みは `serial` で1件ずつ行います。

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

- 写真は最初から見えています。点数が決まるまでは少し暗く（`glow-wait`）、段階の名前の場所に途中の一文が出ます。はじめは「なんてん かな？」、一の位が決まると「□5てん！ まえの かずは…？」です（`effects.js` の `reveal`。数字は一の位。両方の画面で同じ）。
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
| 6 | 点数、段階の名前、ひとこと、`.message`、`.actions` | 文字の列（`.board-show-text`） |
| 40、50 | 押して広げた履歴の写真（50） | 大きな表示の全体が 40 |

- **中央端末の文字は、もう飾りより手前です。** 見えにくいのは、チーム名、お題、点数、段階の名前に背景がなく、すぐ後ろを星や花火が通るからです。背景の色があるのはひとことだけです。
- はじける星は点数の真ん中から四方へ画面の短い辺の最大45%（計算上の上限 315px）まで飛ぶので、同じ列のチーム名とお題の後ろを通りやすくなっています。花火（`widePlace`）とハート（`makeHearts`）は画面の横幅いっぱいに散らし、文字の場所をよけません。
- `.message` と `.actions` はどちらも `z-index: 6` です。HTML では `.message` が先、`.actions` が後なので、**重なると `.actions` が手前になります。**
- `.actions` は `position: sticky` で画面の下に残ります。中身はお題の札、撮影ボタンと、出ているときは「もう一度 おくる」「ページを よみこみなおす」です。ボタンは1つ72px 以上、すき間は14pxです。
- 結果が出ると、画面は結果の上端に合わせて動きます。`.message` は結果のすぐ下にあるので、写真、点数、ひとことで高さを使うと `.actions` の後ろに入ります。失敗のときは「もう一度 おくる」が増えて `.actions` が高くなるので、さらに隠れます。知らせを出す `say` は、画面を動かしません。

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

- `JS_PATCHES`：`team.js`、`board.js`、`qr.js` の決まった行を置きかえます（画像の場所は `team.js` と `board.js` の両方）。元の文字が見つからないと止まります。
- HTML に `mock-config.js` と `mock-api.js` を足し、本物の JS より先に読みます。
- `config/` の3つのファイルと QR を `mock-config.js` に埋め込みます。

API の答え方の違いは [api-documentation.md](api-documentation.md) の「モックの API」にあります。

## 一緒に直す場所

| 変えること | 一緒に見る場所 |
|---|---|
| `public/js/` にファイルを足す | `build-mock.js` の写すファイルの一覧（名前の決め打ち）。本番は `public/js` 全体を写すので不要 |
| 発表の途中の一文 | `effects.js` の `reveal`、`test/effects.test.js`（文の完全な一致を確かめている）。両方の画面に出る |
| 撮影ページの知らせの文 | `team.js`。ボタンの文は `team.html`。ボタンの名前は知らせの文の中にも出てくる。`README.md` の30分テストの手順にも同じ文がある |
| `team.js`、`board.js` の URL や画像の場所の行 | `build-mock.js` の `JS_PATCHES`。画像の場所を新しいファイルに書くなら、置きかえも足す |
| `config` の返す中身 | `server/app.js`、`team.js` と `board.js` の `loadConfig`、`build-mock.js` の埋め込み、`mock-api.js` の `config`、`test/app.test.js` |
| 写真の記録の項目 | `server/app.js` の受付、`store.js` の `add`、`aws-store.js` の `add`・`claimNumber`・`toRecord`、`mock-api.js`、`test/aws-store.test.js` と `test/store.test.js`。画面は `board.js`、`history.js`、`comments.js`。前の記録には新しい項目がない |
| 記録を書きかえる処理 | 2つの置き場、`test/helpers/aws-mocks.js`（`UpdateCommand` は `attribute_exists` などの条件と `SET` だけ）、変わったことを画面に伝える方法（今はひとことだけ） |
| Lambda から新しい AWS のサービスを呼ぶ | `package.json` と `package-lock.json`、`server/lambda.js` の `createHandler`（クライアントを引数で受ける）、`infra/lib/app-stack.js` の権限と環境変数、`test/helpers/aws-mocks.js`、`test/lambda.test.js`、`infra/test/stacks.test.js` |
| Lambda の環境変数、メモリ、時間の上限 | `infra/lib/app-stack.js` と `infra/test/stacks.test.js`。環境変数は名前の一覧が完全に一致すること、時間は Lambda も API Gateway も 15秒であることを確かめている |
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
