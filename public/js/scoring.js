// 幸せ度の計算（FR2、FR2.1、FR2.2）
// ブラウザ（ES モジュール）と Node のテストの両方で使う。
//
// faces: 顔ごとの happy の確からしさ（0〜1）の配列。
//        数値そのもの、または { happy: number } の形どちらでもよい。
// 戻り値: 0〜100 の整数（いちばん高い人の点数）。顔が0人なら null。

function toHappy(face) {
  const v = typeof face === 'number' ? face : face && face.happy;
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

export function happinessScore(faces) {
  if (!Array.isArray(faces) || faces.length === 0) return null;
  const best = Math.max(...faces.map(toHappy));
  return Math.min(100, Math.max(0, Math.round(best * 100)));
}
