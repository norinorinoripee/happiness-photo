// まだ送れていない写真の列（FR2）
// 送れなかった写真は、次の写真を撮っても列に残し、次に送るときに一緒に送り直す。
// DOM に触らないので、Node のテストでも使える。

// 残りの写真も送れない失敗か。
// 通信そのものができない（fetch の TypeError）、セッションが閉じている（409）、URL が使えない（404）
function stopsAll(err) {
  return err instanceof TypeError || err?.status === 409 || err?.status === 404;
}

// send(shot): 1枚を送り、サーバーの返事を返す関数。送れなければ例外を投げる。
// サーバーに断られたときの例外には、status（HTTP の状態コード）を付ける
export function createOutbox(send) {
  const shots = [];

  // 新しい写真から順に全部送る。戻り値は、残った枚数。
  // 残りも送れない失敗（stopsAll）なら、そこでやめる。
  // ほかの理由で断られた写真があっても、残りの写真は送る。
  async function flush({ onSent, onError }) {
    for (const shot of [...shots].reverse()) {
      let result;
      try {
        result = await send(shot);
      } catch (err) {
        onError(err);
        if (stopsAll(err)) break;
        continue;
      }
      shots.splice(shots.indexOf(shot), 1);
      onSent(shot, result);
    }
    return shots.length;
  }

  return {
    get size() { return shots.length; },
    add: (shot) => { shots.push(shot); },
    flush,
  };
}
