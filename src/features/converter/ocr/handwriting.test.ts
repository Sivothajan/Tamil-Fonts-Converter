import { expect, test } from 'bun:test';

import { decodeHandwritingCtc, handwritingInput } from './handwriting';
test('handwriting CTC uses two reserved classes and collapses consecutive repeats', () => {
  const vocab = ['அ', 'ம', '்'];
  const ids = [2, 2, 0, 3, 4, 0, 4, 1];
  const logits = new Float32Array(ids.length * 5).fill(-5);
  ids.forEach((id, index) => (logits[index * 5 + id] = 5));
  expect(
    decodeHandwritingCtc(logits, [1, ids.length, 5], ids.length, vocab).text
  ).toBe('அம்்');
});
test('handwriting preprocessing produces 64 grayscale rows with stride-4 padding', () => {
  const pixels = {
    width: 8,
    height: 4,
    data: new Uint8ClampedArray(8 * 4 * 4).fill(255),
  };
  const input = handwritingInput(pixels, [
    { x: 0, y: 0 },
    { x: 7, y: 0 },
    { x: 7, y: 3 },
    { x: 0, y: 3 },
  ]);
  expect(input.width % 4).toBe(0);
  expect(input.tensor.length).toBe(64 * input.width);
  expect([...input.tensor].every((value) => value === 0)).toBe(true);
});
