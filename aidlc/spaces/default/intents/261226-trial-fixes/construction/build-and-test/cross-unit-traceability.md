# 要件の追跡表 — 試しで見つかった7つの修正

判定：**pass**（作られていない要件はない）。Unit 分けはなく、すべて Code Generation で作った。

| ID | 作られたか | 作った段階 | 主なファイル |
|---|---|---|---|
| FR1 | はい | Code Generation | `public/css/app.css`、`public/team.html` |
| FR1.1 | はい | Code Generation | `public/css/app.css`、`public/js/team.js` |
| FR2 | はい | Code Generation | `public/js/outbox.js`、`public/js/team.js` |
| FR3 | はい | Code Generation | `public/js/team.js`、`public/team.html` |
| FR4 | はい | Code Generation | `public/js/team.js` |
| FR5 | はい | Code Generation | `public/js/effects.js` |
| FR6 | はい | Code Generation | `public/css/app.css` |
| NFR1 | はい | Code Generation | `scripts/build-mock.js`、`test/` |
| NFR2 | はい | Code Generation | `public/team.html`、`public/js/team.js` |

## 作られていないもの

なし。
