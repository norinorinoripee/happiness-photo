import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createTopicPicker } from '../public/js/topics.js';

const topics = JSON.parse(await readFile(new URL('../config/topics.json', import.meta.url), 'utf8'));

// 決まった数を順に返す乱数
function sequence(...values) {
  let i = 0;
  return () => values[i++ % values.length];
}

test('FR1.1: 20個のお題は、20回続けて重ならずに全部出る', () => {
  const picker = createTopicPicker(topics, sequence(0.9, 0.1, 0.5, 0.3, 0.7));
  const seen = [picker.current];
  while (seen.length < topics.length) seen.push(picker.next());
  assert.equal(topics.length, 20);
  assert.deepEqual([...seen].sort(), [...topics].sort());
  assert.notDeepEqual(seen, topics); // 書いた順のままではない
});

test('FR1: 次のお題は今とちがう。使い切って混ぜ直したときも、直前と同じお題は続かない', () => {
  for (const value of [0, 0.3, 0.6, 0.99]) {
    const picker = createTopicPicker(['あ', 'い', 'う'], () => value);
    for (let i = 0; i < 12; i++) {
      const before = picker.current;
      assert.notEqual(picker.next(), before, `乱数=${value} ${i}回目`);
    }
  }
});

test('NFR1: お題が1個や0個でも、配列でなくても止まらない', () => {
  const one = createTopicPicker(['ピース！']);
  assert.equal(one.current, 'ピース！');
  assert.equal(one.next(), 'ピース！');
  for (const none of [[], undefined, null, 'ピース！']) {
    const picker = createTopicPicker(none);
    assert.equal(picker.current, '');
    assert.equal(picker.next(), '');
  }
});
