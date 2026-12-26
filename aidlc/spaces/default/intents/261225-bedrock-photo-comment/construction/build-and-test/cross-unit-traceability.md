# 要件の追跡表 — 写真のひとこと（Bedrock）

判定：**pass**（作られていない要件はない）。Unit 分けはなく、すべて Code Generation で作った。FR1 と FR2 は、枝番の要件で追う。

| ID | 作られたか | 作った段階 | 主なファイル |
|---|---|---|---|
| FR1.1 | はい | Code Generation | `public/js/team.js` |
| FR1.2 | はい | Code Generation | `public/js/board.js` |
| FR1.3 | はい | Code Generation | `server/aws-store.js` |
| FR1.4 | はい | Code Generation | `server/commenter.js` |
| FR2.1 | はい | Code Generation | `server/commenter.js` |
| FR2.2 | はい | Code Generation | `server/app.js` |
| NFR1 | はい | Code Generation | `server/app.js` |
| NFR2 | はい | Code Generation | `public/js/team.js` |
| NFR3 | はい | Code Generation | `server/commenter.js` |
| NFR4 | はい | Code Generation | `infra/lib/app-stack.js` |
| NFR5 | はい | Code Generation | `infra/lib/app-stack.js` |
| NFR6 | はい | Code Generation | `infra/config.js` |

## 作られていないもの

なし。FR1.4、NFR2、NFR3 の本番での確かめは `build-and-test-summary.md` にある。
