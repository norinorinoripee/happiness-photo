// 撮る前に出すお題の順番（FR1、FR1.1）
// DOM には触らない。混ぜた山から1つずつ出し、使い切るまで同じお題は出さない。

function shuffle(items, random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// current: 今のお題（お題が1つもなければ ''）
// next():  次のお題に進み、それを返す
export function createTopicPicker(topics, random = Math.random) {
  const all = [...new Set(Array.isArray(topics) ? topics : [])].filter((t) => typeof t === 'string' && t !== '');
  let deck = [];
  let current = '';

  function next() {
    if (deck.length === 0) {
      deck = shuffle(all, random);
      // 混ぜ直したとき、直前と同じお題を続けない
      if (deck.length > 1 && deck[0] === current) deck.push(deck.shift());
    }
    current = deck.shift() ?? '';
    return current;
  }

  next();
  return {
    next,
    get current() {
      return current;
    },
  };
}
