## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-16
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Minor | public/js/team.js > detectFaces / loadModels | 表情判定（face-api の読み込みと、笑顔が無表情より高い点になること）は、実際のスマホのブラウザでは未確認。単体テストは点数計算だけを対象にしており、FR2・FR3 の合格条件は本番前の30分テストまで確かめられない。 | 本番前の30分テストの最初に、笑顔と無表情の写真を各チームのスマホで撮り、点数の差を確かめる。判定が合わなければ `scoreThreshold`（0.4）や光り方の点数を設定で調整する。 | New |
| R-02 | Minor | public/js/team.js > trySend | 送信が 4xx で失敗した場合（前段のサーバーが 413 を返すなど）も「もう一度 おくる」が同じ写真を送り直すだけで、永久に失敗し続ける。通信の一時的な失敗には効くため、イベントを止めるものではなく、次の撮影をすれば新しい写真に置き換わる。 | 本番のホスティング先で、約1MB の写真を送れることを30分テストで確かめる。必要なら、再送が続けて失敗したときの案内を足す。 | New |
| R-03 | Minor | server/app.js > api.get('/photos'), public/js/board.js > poll | 中央端末の一覧は写真が増えるほど画面の要素も増え、サーバー側も毎回全件を走査する。30分・4チームの規模では問題にならないが、長時間の利用では重くなる。 | 30分テストで中央端末の動きを見る。重いと感じたら、表示する枚数を絞る。 | New |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| npm test | PASS: 16 件中 16 件成功、失敗 0 件 | 保存、点数、光り方、API の鍵確認・入力検証の動作を確認した。画面の動きはブラウザの中でしか動かないため対象外で、30分テストで確かめる。 |

### Summary

要件 FR1〜FR5 と NFR4 に対応する実装が確認でき、中断・データ消失・非家族への写真の公開につながる欠陥は見つからなかった（鍵は定数時間で比較され、保存は1件ずつ順番に書く。壊れた記録では黙って捨てずに起動を止める）。見つけた3点は、本番前の30分テストで確かめながら調整できる Minor のみで、READY とする。
