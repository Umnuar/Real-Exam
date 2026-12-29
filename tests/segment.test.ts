import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseDocx } from '../src/lib/docx.ts';
import { plain } from '../src/lib/rich.ts';
import { segment } from '../src/lib/segment.ts';
import { read } from './helpers.ts';

const qs = (r: ReturnType<typeof read>) => r.sections.flatMap(s => s.questions);

test('đề mẫu Word: đủ câu, đúng dạng, đúng điểm, đúng đáp án', async () => {
  const b = readFileSync('public/samples/de-mau-toan.docx');
  const s = segment(await parseDocx({ arrayBuffer: async () => b } as unknown as Blob), { wrap: false, fileName: 'x.docx' });
  expect(s.sections.map(x => [x.type, x.questions.length])).toEqual([['mcq', 6], ['tf', 2], ['short', 3], ['essay', 2]]);
  expect(qs(s).map(q => q.answer).slice(0, 11)).toEqual(['A', 'C', 'A', 'C', 'B', 'B', 'DSDD', 'DDSD', '6', '3', '5']);
  expect(qs(s).reduce((n, q) => n + q.points, 0)).toBe(10);
  expect(qs(s).every(q => q.pointsFromFile && !q.flags.length)).toBe(true);
  expect(s.minutes).toBe(45);
  expect(s.leak).toBe('tail');
  expect(qs(s)[11].answer).toContain('2/((x−1))^2'.slice(0, 2));
});

describe('khung đề 2025', () => {
  const s = read(`
    KỲ THI TỐT NGHIỆP THPT
    Thời gian làm bài 90 phút, không kể thời gian phát đề
    PHẦN I. Thí sinh trả lời từ câu 1 đến câu 2. Mỗi câu hỏi thí sinh chỉ chọn một phương án.
    Câu 1. Hỏi một? A. a1 B. b1 C. c1 D. d1
    Câu 2. Hỏi hai?
    A. a2\\tB. b2
    C. c2\\tD. d2
    PHẦN II. Thí sinh trả lời từ câu 1 đến câu 1. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.
    Câu 1. Cho hàm số.
    a) Ý một
    b) Ý hai
    c) Ý ba
    d) Ý bốn
    PHẦN III. Thí sinh trả lời từ câu 1 đến câu 2.
    Câu 1. Tính giá trị.
    Câu 2. Tính tổng.
    ----- HẾT -----`);
  test('nhận đúng ba phần', () => {
    expect(s.sections.map(x => x.type)).toEqual(['mcq', 'tf', 'short']);
    expect(s.minutes).toBe(90);
    expect(qs(s)[1].options.map(o => o.html)).toEqual(['a2', 'b2', 'c2', 'd2']);
    expect(qs(s)[0].stem).toBe('<p>Hỏi một?</p>');
  });
  test('phần không ghi dạng và điểm thì báo để soát, không tự coi là chắc', () => {
    expect(s.sections[2].questions.every(q => q.flags.length > 0)).toBe(true);
    expect(qs(s).every(q => !q.pointsFromFile)).toBe(true);
  });
  test('đáp án không có thì để trống', () => expect(qs(s).every(q => q.answer === '')).toBe(true));
});

test('ngữ liệu dùng chung gắn vào câu đứng sau nó', () => {
  const s = read(`
    Question 1. Pick one. A. a B. b C. c D. d
    Read the following passage and answer questions 2 to 3.
    Once upon a time.
    Question 2. Who? A. a B. b C. c D. d
    Question 3. When? A. a B. b C. c D. d`);
  expect(qs(s).map(q => q.num)).toEqual([1, 2, 3]);
  expect(plain(qs(s)[1].context!)).toContain('Once upon a time.');
  expect(qs(s)[0].options[3].html).toBe('d');
});

test('đánh số trần, không có chữ Câu', () => {
  const s = read(`
    1. One? A. a B. b C. c D. d
    2. Two? A. a B. b C. c D. d
    3. Three? A. a B. b C. c D. d`);
  expect(qs(s)).toHaveLength(3);
});

test('sót câu và thiếu phương án bị gắn cờ', () => {
  const s = read(`
    Câu 1. X? A. a B. b C. c D. d
    Câu 2. X? A. a B. b C. c D. d
    Câu 4. X? A. a B. b C. c`);
  expect(qs(s)[2].flags.join()).toMatch(/nhảy từ 2 sang 4/);
  expect(qs(s)[2].flags.join()).toMatch(/Chỉ thấy 3 phương án/);
});

test('nhắc tới câu khác không bị hiểu là câu mới', () => {
  const s = read(`
    Câu 1. X? A. a B. b C. c D. d
    Câu 1 và câu 2 dùng chung hình
    Câu 2. Y? A. a B. b C. c D. d`);
  expect(qs(s).map(q => q.num)).toEqual([1, 2]);
});

test('điểm: từng câu, chia đều tổng, thang đúng/sai', () => {
  const s = read(`
    I. TRẮC NGHIỆM (3,0 điểm)
    Câu 1. X? A. a B. b C. c D. d
    Câu 2. X? A. a B. b C. c D. d
    II. TỰ LUẬN (7,0 điểm)
    Câu 3 (4,0 điểm). Giải phương trình.
    Câu 4 (3,0 điểm). Chứng minh.
    a) Ý một.
    b) Ý hai.`);
  expect(qs(s).map(q => [q.type, q.points])).toEqual([['mcq', 1.5], ['mcq', 1.5], ['essay', 4], ['essay', 3]]);
  expect(plain(qs(s)[3].stem)).toContain('b) Ý hai.');
  const t = read(`
    PHẦN II. Câu trắc nghiệm đúng sai. Đúng 1 ý được 0,2 điểm; đúng 2 ý được 0,4 điểm; đúng 3 ý được 0,6 điểm; đúng 4 ý được 1 điểm.
    Câu 1. X
    a) m
    b) n
    c) p
    d) q`);
  expect(t.sections[0].tfScale).toEqual([0.2, 0.4, 0.6, 1]);
});

test('lời giải in kèm từng câu bị tách khỏi đề và khoá đề gốc', () => {
  const s = read(`
    Câu 1. X? A. a B. b C. c D. d
    Lời giải
    Vì thế này. Chọn B.
    Câu 2. Y? A. a B. b C. c D. d
    Đáp án: C`);
  expect(qs(s).map(q => q.answer)).toEqual(['B', 'C']);
  expect(s.leak).toBe('inline');
  expect(JSON.stringify(qs(s).map(q => [q.stem, q.options]))).not.toContain('thế này');
  expect(qs(s)[1].options[3].html).toBe('d');
});

test('ô "Đáp án: ....." của câu trả lời ngắn vẫn là nội dung đề', () => {
  const s = read(`
    PHẦN III. Trả lời ngắn
    Câu 1. Tính tổng.
    Đáp án: ..........
    Câu 2. Tính hiệu.
    Đáp án: ..........`);
  expect(plain(qs(s)[0].stem)).toContain('Đáp án: ....');
  expect(s.leak).toBe('none');
});

describe('bảng đáp án', () => {
  const de = `
    PHẦN I. Trắc nghiệm nhiều lựa chọn
    Câu 1. X? A. a B. b C. c D. d
    Câu 2. X? A. a B. b C. c D. d
    PHẦN II. Đúng sai
    Câu 1. X
    a) m
    b) n
    c) p
    d) q
    PHẦN III. Trả lời ngắn
    Câu 1. X`;
  const want = ['C', 'D', 'DSSD', '-1,5'];
  test('dòng 1.C 2.D', () => {
    const s = read(de + `
      ĐÁP ÁN
      PHẦN I
      1.C 2.D
      PHẦN II
      1. a) Đ b) S c) S d) Đ
      PHẦN III
      Câu 1: -1,5`);
    expect(qs(s).map(q => q.answer)).toEqual(want);
  });
  test('không ghi tên phần thì theo thứ tự đánh số lại', () => {
    const s = read(de + `
      BẢNG ĐÁP ÁN
      Câu 1 2
      Đáp án C D
      Câu 1. Đ S S Đ
      1. -1,5`);
    expect(qs(s).map(q => q.answer)).toEqual(want);
  });
  test('đáp án sai dạng thì bỏ qua', () => {
    const s = read(de + `
      ĐÁP ÁN
      PHẦN I
      Câu 1. 12
      PHẦN III
      1. A`);
    expect(qs(s).map(q => q.answer)).toEqual(['', '', '', '']);
  });
});
