// 端末やブラウザの違いへの備え（FR2、FR3.1）。DOM に触らないので、Node のテストでも使える。

const SHOT_KEY = 'happiness-photo:shot';
const LITE_KEY = 'happiness-photo:lite';

// Android の、アプリの中のブラウザ（LINE など）か。ここでは撮影ボタンを押してもカメラが開かないことがある。
// 「; wv)」は、Android のアプリが画面の中に Web ページを出すときの名乗り
export function isAndroidInAppBrowser(userAgent) {
  return /Android/.test(userAgent) && /; wv\)|\bLine\/|\bFBA[NV]\/|\bInstagram\b/.test(userAgent);
}

// 撮影の途中でページが落ちたことを、読み込み直したあとに知る。
// begin から end までの間に end も pagehide もなく消えたら、落ちたとみなす。isLite はタブを閉じるまで続く。
// storage は sessionStorage。使えないときは、いつもの動きのまま続ける。
export function createCrashGuard(getStorage) {
  let storage = null;
  let isLite = false;
  try {
    storage = getStorage();
    if (storage.getItem(SHOT_KEY)) storage.setItem(LITE_KEY, '1');
    storage.removeItem(SHOT_KEY);
    isLite = storage.getItem(LITE_KEY) === '1';
  } catch (err) {
    console.error('前に落ちたかを調べられませんでした:', err);
  }
  const attempt = (fn) => {
    try {
      if (storage) fn(storage);
    } catch (err) {
      console.error('撮影中の印を書けませんでした:', err);
    }
  };
  return {
    isLite,
    begin: () => attempt((s) => s.setItem(SHOT_KEY, '1')),
    end: () => attempt((s) => s.removeItem(SHOT_KEY)),
  };
}
