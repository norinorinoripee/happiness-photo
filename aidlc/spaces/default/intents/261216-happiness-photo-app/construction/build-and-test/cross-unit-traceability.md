# 要件ごとの対応表（Cross-Unit Traceability）

`aidlc engine sensor-traceability --stage build-and-test` の結果から作った。`poc` のため Unit はなく、作業全体（Code Generation のステージ単位）で1つ。

**判定：合格（未対応の要件 0 件、ほかに渡したまま作られていない要件 0 件）**

| ID | 対応 | 作ったステージ | 対応するファイル | 確かめ方 |
|---|---|---|---|---|
| FR1.1 | 対応済み | code-generation | `server/app.js` | 単体テスト（Node）、スモークテスト（Chromium） |
| FR2.1 | 対応済み | code-generation | `public/js/scoring.js` | 単体テスト（Node）、スモークテスト（Chromium） |
| FR2.2 | 対応済み | code-generation | `public/js/scoring.js` | 単体テスト（Node）、見本調べ（Chromium） |
| FR3.1 | 対応済み | code-generation | `public/js/glow.js` | 単体テスト（Node） |
| FR4.1 | 対応済み | code-generation | `public/js/board.js` | 単体テスト（Node）、スモークテスト（Chromium） |
| FR5 | 対応済み | code-generation | `server/store.js` | 単体テスト（Node） |
| NFR1 | 対応済み | code-generation | `public/js/team.js` | スモークテストで失敗のあとも撮影を続けられることを確かめた（Chromium）。30分テストはまだ（実機が必要） |
| NFR2 | 対応済み | code-generation | `README.md` | AI を自分のサーバーから配ることを確かめた（Chromium）。モバイル回線での確かめはまだ（実機が必要） |
| NFR3 | 対象外 | code-generation | 待ち時間に上限を設けない要件のため、作るものはない（RA-Q3） | なし |
| NFR4 | 対応済み | code-generation | `server/app.js` | 単体テスト（Node）、スモークテスト（Chromium） |

親の要件 FR1、FR2、FR3、FR4 は、その下の要件（FR1.1、FR2.1 など）で追っている。FR2・FR3・FR4 は、スモークテストでも直接確かめた。

## 未対応の要件

なし。
