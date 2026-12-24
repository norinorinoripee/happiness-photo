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
| 画面とテストで使う計算 | `public/js/glow.js`、`scoring.js` |
| 入口 | `server/index.js`、`server/lambda.js` |
| 経路と入力の確かめ | `server/app.js` |
| 置き場 | `server/store.js`、`server/aws-store.js` |
| 設定 | `config/*.json`、`infra/config.js`、`infra/cdk.json`、`.env.example` |
| 構成 | `infra/bin/app.js`、`infra/lib/*.js`、`infra/bootstrap/*` |
| ビルド | `scripts/build-mock.js`、`scripts/build-lambda.js` |

## 光る処理

### 流れ

```mermaid
flowchart LR
  conf["config/glow.json"] --> route["GET config"]
  route --> pick["glow.js pickTier"]
  score["点数"] --> pick
  pick --> team["team.js applyGlow"]
  pick --> board["board.js renderItem"]
  team --> css["glow.css"]
  board --> css
```

文字での説明：段階の表はサーバーから画面に渡ります。`pickTier` が点数から段階を1つ選び、画面の JS が枠に `glow-level-N` のクラスと、色の変数 `--glow-color` を付けます。見た目は `glow.css` が決めます。

### 段階

| 点数 | 名前 | 色 | level | 今の見た目 |
|---|---|---|---|---|
| 0〜39 | 光らない | `#cccccc` | 0 | 薄い灰色の影だけ。段階の色は使わない |
| 40〜69 | ふんわり | `#ffd76e` | 1 | 影が 3秒の周期でふくらむ |
| 70〜89 | きらきら | `#ffb300` | 2 | 影と明るさが 1.4秒の周期で変わる |
| 90〜100 | まぶしい | `#ff4fa3` | 3 | 二重の影と明るさが 0.9秒の周期で変わり、白い帯が 1.8秒ごとに流れる |

### 画面ごとの違い

| 点 | 撮影ページ | 中央端末ページ |
|---|---|---|
| 枠の要素 | 1つを使い回す（`#result-frame`） | 写真ごとに新しく作る |
| 光るきっかけ | `showResult`。送信の前 | `renderItem`。問い合わせで届いたとき |
| 同時に光る数 | 1枚 | 届いた全部。上限はない |
| 段階の名前 | `.tier-label` | `.board-tier`（専用の CSS はない） |
| 設定を読むとき | ページを開いたとき。失敗なら次の撮影のとき | 最初の問い合わせのとき |

### 変えるときに知っておくこと

- `glow.css` は `app.css` のあとに読まれます。そのため `.photo-frame` の `overflow: hidden` を `.glow` の `overflow: visible` が上書きし、枠の外に飾りを出せます。角の丸みは `.glow img` が受け継ぎます。
- `.photo-frame` は `line-height: 0` です。枠の中に文字を足すなら、行の高さを決め直します。
- `::after` は level 3 の白い帯が使っています。`::before` は空いています。
- 動きはどれも無限に繰り返します。1回だけの演出や、JS で終わりを受け取る処理はありません。
- `applyGlow` はクラスを外してすぐ付け直します。前と同じ段階だと、アニメーションは始めからにならないことがあります。
- 中央端末は、開いたときの過去の写真も、あとから届く写真も、`poll()` の同じ処理で足します。新着だけを区別する印はありません。
- 中央端末の写真の間は 28px です。level 3 の影は最大で 120px のぼかしと 44px の広がりがあり、隣の写真に重なります。
- 端末で「動きを減らす」を選んでいると、アニメーションは止まり、影だけが残ります。新しい動きもこの設定に入れる必要があります。
- 段階の項目は、サーバーが中身を変えずに画面へ渡します。`glow.json` に項目を足しても、サーバーの変更はいりません。

### 一緒に直す場所

| 変えること | 一緒に見る場所 |
|---|---|
| `public/js/` にファイルを足す | `scripts/build-mock.js` の写すファイルの一覧（名前の決め打ち）。本番は `public/js` 全体を写すので不要 |
| `team.js`、`board.js` の URL や画像の場所の行 | `scripts/build-mock.js` の `JS_PATCHES`。文字が合わないとモック作りが止まる |
| `public/css/` にファイルを足す | HTML の読み込み。モックと本番はフォルダごと写す |
| 画像や音など、新しいフォルダを足す | `server/app.js` の配る場所、`deploy-aws.yml` の `aws s3 sync`、`build-mock.js` |
| 段階の数や境目 | `test/glow.test.js`（境目）、`test/app.test.js`（4つであること）、`README.md` |

## コードの書き方

- ES モジュール、2文字の字下げ、シングルクォート、セミコロンあり、camelCase です。
- フレームワークは使わず、画面の要素は `document.createElement` と `textContent` で作ります。
- ファイルの先頭に、役目と要件の番号を日本語で書きます。
- 子ども向けの文は、ひらがなを中心にして言葉の間を空けます。
- AWS のクライアント、時刻、待ち時間は引数で渡し、テストで差し替えます。
- テストの名前は、要件の番号と日本語の文です。
