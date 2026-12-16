// 光り方の段階を選ぶ（FR3、FR3.1、FR4.1）
// スマホと中央端末で同じ関数を使うので、同じ点数なら同じ段階で光る。
//
// tiers: [{ min, label, color, level }] の配列（並び順は問わない）
// 戻り値: score が min 以上の段階のうち、min がいちばん大きいもの。
//         当てはまる段階がなければ null。

export function pickTier(score, tiers) {
  const s = Number(score);
  if (!Number.isFinite(s) || !Array.isArray(tiers)) return null;
  let best = null;
  for (const tier of tiers) {
    if (!tier || !Number.isFinite(Number(tier.min))) continue;
    if (s >= Number(tier.min) && (best === null || Number(tier.min) > Number(best.min))) {
      best = tier;
    }
  }
  return best;
}
