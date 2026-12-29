import { expect, test } from 'vitest';
import JSZip from 'jszip';
import { cutDocx, parseDocx } from '../src/lib/docx.ts';
import { stripMargins } from '../src/lib/pdfLines.ts';
import { segment } from '../src/lib/segment.ts';
import { nameParts, splitExams } from '../src/lib/split.ts';
import { blocks, docx, p, r, read } from './helpers.ts';

const de = (ten: string, het = true) => `SỞ GD VÀ ĐT
${ten}
Thời gian làm bài: 45 phút
PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn (3,0 điểm).
${[1, 2, 3].map(n => `Câu ${n}. Hỏi ${ten} số ${n}?\nA. một\nB. hai\nC. ba\nD. bốn`).join('\n')}
PHẦN II. Câu trắc nghiệm trả lời ngắn (1,0 điểm).
Câu 1. Tính ${ten}?
Câu 2. Tính tiếp?${het ? '\n---------- HẾT ----------' : ''}`;
const chay = (t: string) => {
  const b = blocks(t);
  return splitExams(b).map(x => ({ ...segment(b.slice(x.from, x.to), { wrap: false, fileName: 'f', key: x.key }), warning: x.warning, code: x.code }));
};
const dapAn = (s: ReturnType<typeof chay>[number]) => s.sections.map(x => x.questions.map(q => q.answer).join('|'));

test('nhiều đề không có đáp án: tách đủ, không lấy đề sau làm đáp án', () => {
  const l = chay([7, 8, 9].map(n => de(`ĐỀ ÔN TẬP CUỐI KÌ I – ĐỀ TỰ LUYỆN SỐ ${n}`)).join('\n'));
  expect(l.map(s => s.title)).toEqual([7, 8, 9].map(n => `ĐỀ ÔN TẬP CUỐI KÌ I – ĐỀ TỰ LUYỆN SỐ ${n}`));
  for (const s of l) {
    expect(s.sections.map(x => x.questions.length)).toEqual([3, 2]);
    expect(dapAn(s)).toEqual(['||', '|']);
    expect([s.minutes, s.warnings, s.leak]).toEqual([45, [], 'none']);
    expect(s.header).toContain('SỞ GD');
  }
});
test('không có dòng HẾT vẫn tách được', () => expect(chay(de('ĐỀ SỐ 1', false) + '\n' + de('ĐỀ SỐ 2', false)).map(s => s.code)).toEqual(['1', '2']));
test('đáp án gom cuối file theo tên đề', () => {
  const l = chay(`${de('ĐỀ SỐ 1')}\n${de('ĐỀ SỐ 2')}\nĐÁP ÁN\nĐỀ SỐ 1\nPHẦN I\n1A 2B 3C\nPHẦN II\nCâu 1: 12\nCâu 2: 5\nĐỀ SỐ 2\nPHẦN I\n1D 2D 3A\nPHẦN II\nCâu 1: 7\nCâu 2: 8`);
  expect(l.map(dapAn)).toEqual([['A|B|C', '12|5'], ['D|D|A', '7|8']]);
});
test('đáp án ngay sau từng đề', () => {
  const l = chay(`${de('ĐỀ SỐ 1')}\nĐÁP ÁN ĐỀ SỐ 1\nPHẦN I\n1A 2B 3C\n${de('ĐỀ SỐ 2')}\nĐÁP ÁN ĐỀ SỐ 2\nPHẦN I\n1D 2D 3A`);
  expect(l.map(s => dapAn(s)[0])).toEqual(['A|B|C', 'D|D|A']);
  expect(l.map(s => s.leak)).toEqual(['tail', 'tail']);
});
test('bảng đáp án theo cột mã đề', () => {
  const ma = (n: number) => `ĐỀ KIỂM TRA\nMã đề ${n}\n${[1, 2, 3].map(i => `Câu ${i}. Hỏi?\nA. một\nB. hai\nC. ba\nD. bốn`).join('\n')}\nHẾT`;
  const b = blocks(`${ma(101)}\n${ma(102)}\nBẢNG ĐÁP ÁN\nx`);
  b[b.length - 1] = { runs: [{ t: '\uFFFC' }], brk: true, table: [['Câu', '101', '102'], ['1', 'A', 'D'], ['2', 'B', 'C'], ['3', 'C', 'B']] };
  const s = splitExams(b);
  expect(s.map(x => x.code)).toEqual(['101', '102']);
  const qs = s.map(x => segment(b.slice(x.from, x.to), { wrap: false, fileName: 'f', key: x.key }).sections[0].questions.map(q => q.answer).join(''));
  expect(qs).toEqual(['ABC', 'DCB']);
  expect(nameParts(['ĐỀ KIỂM TRA', 'ĐỀ KIỂM TRA'], s)).toEqual(['ĐỀ KIỂM TRA – Đề 101', 'ĐỀ KIỂM TRA – Đề 102']);
});
test('đáp án cuối file không ghi của đề nào: không dùng, có báo', () => {
  const l = chay(`${de('ĐỀ SỐ 1')}\n${de('ĐỀ SỐ 2')}\nĐÁP ÁN\nPHẦN I\n1A 2B 3C`);
  expect(l.flatMap(dapAn).join('').replace(/\|/g, '')).toBe('');
  expect(l.every(s => s.warning?.includes('không ghi rõ'))).toBe(true);
});
test('một đề thì giữ nguyên, kể cả khi lời giải chép lại cả đề', () => {
  const b = blocks(`${de('ĐỀ SỐ 1')}\nHƯỚNG DẪN GIẢI\n${de('ĐỀ SỐ 1')}`);
  expect(splitExams(b)).toHaveLength(1);
  expect(splitExams(blocks(de('ĐỀ KIỂM TRA')))).toHaveLength(1);
});
test('không tách được thì cũng không lấy câu hỏi phía sau làm đáp án', () => {
  const sau = `Phiếu khác\nPHẦN I. Câu trắc nghiệm\n${[1, 2, 3, 4, 5].map(n => `Câu ${n}. Khác?\nA. x\nB. y\nC. z\nD. t`).join('\n')}\nPHẦN II. Trả lời ngắn\nCâu 1. 25 là gì?`;
  const s = read(`${de('ĐỀ SỐ 1')}\n${sau}`);
  expect(s.sections.flatMap(x => x.questions).every(q => !q.answer)).toBe(true);
  expect(s.warnings.join()).toContain('nhiều mã đề');
});
test('PDF: tên đề lặp ở đầu trang mở đề không bị coi là tiêu đề chạy', () => {
  const l = (t: string, y: number, page: number) => ({ runs: [{ t }], brk: true, pos: { page, top: y, bottom: y + 0.015 } });
  const trang = (n: number, page: number) => [l(`ĐỀ TỰ LUYỆN SỐ ${n}`, 0.03, page), l('Thời gian làm bài: 45 phút', 0.05, page), l('Câu 1. Hỏi?', 0.09, page)];
  const chayDau = (page: number) => [l(`Trường A – ĐỀ SỐ 3`, 0.03, page), l(`Câu ${page + 1}. Hỏi?`, 0.09, page)];
  expect(stripMargins([trang(7, 0), trang(8, 1)]).lines).toHaveLength(6);
  expect(stripMargins([chayDau(0), chayDau(1), chayDau(2)]).lines).toHaveLength(3);
});
test('Word: file gốc của mỗi đề chỉ còn đề đó', async () => {
  const f = await docx([de('ĐỀ SỐ 1'), de('ĐỀ SỐ 2')].join('\n').split('\n').map(t => p(r(t))).join(''));
  const b = await parseDocx(f), s = splitExams(b);
  const hai = await cutDocx(f, b[s[1].from].at!, Infinity);
  const xml = await (await JSZip.loadAsync(hai)).file('word/document.xml')!.async('string');
  expect(xml).toContain('ĐỀ SỐ 2');
  expect(xml).not.toContain('ĐỀ SỐ 1');
});
test('đầu đề nằm trong bảng Word: vẫn đọc được tên và thời gian', () => {
  const b = blocks('x\n' + de('Đề', true).split('\n').slice(3).join('\n'));
  b[0] = { runs: [{ t: '\uFFFC' }], brk: true, table: [['SỞ GD TRƯỜNG THPT A', 'KIỂM TRA CUỐI KÌ I Môn: Vật lí 10 Thời gian làm bài: 45 phút Mã đề 101']] };
  const s = segment(b, { wrap: false, fileName: 'f' });
  expect([s.title, s.minutes]).toEqual(['KIỂM TRA CUỐI KÌ I', 45]);
});
