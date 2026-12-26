// まだ送れていない写真の列（FR2）
// 送れなかった写真は、次の写真を撮っても列に残し、次に送るときに一緒に送り直す。
// DOM に触らないので、Node のテストでも使える。

// send(shot): 1枚を送り、サーバーの返事を返す関数。送れなければ例外を投げる
export function createOutbox(send) {
  const shots = [];

  // 新しい写真から順に全部送る。戻り値は、残った枚数。
  // 通信そのものができないとき（fetch の TypeError）は、残りも送れないので、そこでやめる。
  // サーバーに断られた写真があっても、ほかの写真は送る。
  async function flush({ onSent, onError }) {
    for (const shot of [...shots].reverse()) {
      let result;
      try {
        result = await send(shot);
      } catch (err) {
        onError(err);
        if (err instanceof TypeError) break;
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
