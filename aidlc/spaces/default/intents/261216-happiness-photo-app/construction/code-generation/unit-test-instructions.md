# 単体テストの手順（Unit Test Instructions）

## 実行のしかた

リポジトリの直下（ワークスペースの直下）で、次のコマンドを実行する。

```bash
npm install && npm test
```

`npm test` は `node --test test/` を実行する。Node.js 22 以上が必要。テストは一時フォルダに保存するので、ほかの準備はいらない。

## テストの一覧（要件ごと、約12件）

| ファイル | テスト | 確かめる要件 |
|---|---|---|
| `test/scoring.test.js` | 笑顔（happy 0.95）の顔は、無表情（happy 0.05）の顔より高い点数になる | FR2 |
| `test/scoring.test.js` | 顔が0人なら `null`（判定できない）を返す | FR2.1 |
| `test/scoring.test.js` | 何人も写っているときは、いちばん高い人の点数になる | FR2.2 |
| `test/scoring.test.js` | 点数は 0〜100 の整数に収まる（範囲外や数でない値でも壊れない） | FR2 |
| `test/glow.test.js` | 点数に合う段階が選ばれる（境目の点数も含む） | FR3 |
| `test/glow.test.js` | 段階の一覧を変えると、選ばれる段階が変わる（並び順がばらばらでも正しく選ぶ） | FR3.1、FR4.1 |
| `test/store.test.js` | 保存した写真と点数が、ストアを作り直しても残っている | FR5 |
| `test/store.test.js` | `after` を付けると、それより新しい写真だけが返る | FR4 |
| `test/app.test.js` | 正しい鍵とチームで写真を送ると保存され、一覧に出る。チームは URL のチームになる | FR1.1、FR4 |
| `test/app.test.js` | 鍵が違うと、ページも API も 404 になる | NFR4 |
| `test/app.test.js` | チームが 1〜4 以外、点数が範囲外、画像が JPEG でないと 400 になり、何も保存されない | FR1.1、FR2 |
| `test/app.test.js` | 設定の API が `config/glow.json` を読み直して返す（ファイルを変えると返る値が変わる） | FR3.1 |

## カバレッジについて

- テスト方針は Minimal（要件ごとの単体テスト）。`poc` のため、行カバレッジの下限は設けない。
- 撮影ページと中央端末ページの画面の動き（カメラ、表情の判定モデル、光る演出の見た目）は単体テストに含めない。表情の判定モデルはブラウザの中でしか動かないため。Build and Test で実際のスマホと中央端末を使って確かめる（NFR1、NFR2 の30分テストを含む）。
