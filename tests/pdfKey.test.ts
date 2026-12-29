import { expect, test } from 'vitest';
import { readKey } from '../src/lib/answerKey.ts';
import { type Item, buildLines } from '../src/lib/pdfLines.ts';

/** Mỗi dòng: chữ đặt theo cột, '' là ô trống. */
const page = (rows: string[][]) => buildLines(rows.flatMap((r, y) => r.flatMap((t, x): Item[] => (t ? [{ t, x: 0.1 + x * 0.07 - t.length * 0.004, w: t.length * 0.008, base: 0.1 + y * 0.025, h: 0.014 }] : []))), 0);
const nums = (a: number, n = 10) => Array.from({ length: n }, (_, i) => String(a + i));
const got = (rows: string[][]) => readKey(page(rows)).map(e => `${e.sec === null ? '' : e.sec + 1 + '/'}${e.num}${e.value}`).join(' ');

test('hàng đáp án PDF còn ô trống vẫn khớp đúng câu', () => {
  expect(got([['PHẦN I'], ['Câu', ...nums(1)], ['Đáp án', ...'CADBCDABDA'], ['Câu', ...nums(11)], ['Đáp án', ...'CBDCAB'], ['Câu', ...nums(21)], ['Đáp án'],
    ['PHẦN II'], ['Câu', 'a', 'b', 'c', 'd'], ['1', ...'ĐSĐS'], ['2', ...'ĐSĐĐ'], ['3']]))
    .toBe('1/1C 1/2A 1/3D 1/4B 1/5C 1/6D 1/7A 1/8B 1/9D 1/10A 1/11C 1/12B 1/13D 1/14C 1/15A 1/16B 2/1Đ S Đ S 2/2Đ S Đ Đ');
});

test('ô trống ở giữa không làm đáp án phía sau dồn lên', () => {
  expect(got([['Câu', ...nums(1, 6)], ['Đáp án', 'A', '', 'C', '', '', 'B']])).toBe('1A 3C 6B');
  expect(got([['Câu', ...nums(1, 6)], ['Đáp án', '12,5', '-3', '', '2025']])).toBe('112,5 2-3 42025');
});

test('"Đáp án" bị ngắt hai dòng, và bảng không có nhãn', () => {
  expect(got([['Câu', ...nums(1, 6)], ['Đáp', 'A', '', 'C'], ['án'], ['Câu', ...nums(7, 6)], ['Đáp', 'B'], ['án']])).toBe('1A 3C 7B');
  expect(got([nums(1, 5), ['A', '', 'C'], nums(6, 5), [...'ABCDA']])).toBe('1A 3C 6A 7B 8C 9D 10A');
});
