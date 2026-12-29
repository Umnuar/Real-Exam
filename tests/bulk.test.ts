import { expect, test } from 'vitest';
import { applyKey, readKey } from '../src/lib/answerKey.ts';
import { blocks, read } from './helpers.ts';

test('nhập nhanh đáp án: điền từng phần và ghi đè được', () => {
  const s = read(`
    PHẦN I. Trắc nghiệm nhiều lựa chọn
    Câu 1. X? A. a B. b C. c D. d
    Câu 2. X? A. a B. b C. c D. d
    PHẦN II. Trả lời ngắn
    Câu 1. X`);
  const key = blocks('PHẦN I\n1A 2C\nPHẦN II\n1: 6');
  expect(readKey(key).map(e => [e.sec, e.num, e.value])).toEqual([[0, 1, 'A'], [0, 2, 'C'], [1, 1, '6']]);
  expect(applyKey(key, s.sections, 'user')).toBe(3);
  expect(applyKey(blocks('PHẦN I\n1B'), s.sections, 'user')).toBe(1);
  expect(s.sections[0].questions[0].answer).toBe('B');
});
