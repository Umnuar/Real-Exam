import { expect, test } from 'vitest';
import { format, parseDocx } from '../src/lib/docx.ts';
import { mathText, textOf } from '../src/lib/rich.ts';
import { segment } from '../src/lib/segment.ts';
import { docx, p, r } from './helpers.ts';

const read = async (body: string, num = '') => segment(await parseDocx(await docx(body, num)), { wrap: false, fileName: 'a.docx' });

test('số câu và phương án đánh số tự động của Word', async () => {
  const lvl = (fmt: string, text: string) => `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/></w:lvl>`;
  const num = `<w:abstractNum w:abstractNumId="0">${lvl('decimal', 'Câu %1.')}</w:abstractNum><w:abstractNum w:abstractNumId="1">${lvl('upperLetter', '%1.')}</w:abstractNum>
    <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${[2, 3].map(i => `<w:num w:numId="${i}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}`;
  const n = (id: number) => `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`;
  const s = await read([2, 3].map(k => p(r('Hỏi?'), n(1)) + ['w', 'x', 'y', 'z'].map(t => p(r(t), n(k))).join('')).join(''), num);
  const q = s.sections[0].questions;
  expect(q.map(x => x.num)).toEqual([1, 2]);
  expect(q[1].options.map(o => o.key + o.html)).toEqual(['Aw', 'Bx', 'Cy', 'Dz']);
});

test('đáp án tô đỏ được nhận và bị xoá dấu khỏi bản làm bài', async () => {
  const red = '<w:color w:val="FF0000"/>';
  const s = await read(p(r('Câu 1. X?')) + p(r('A.') + r(' a ') + r('B.', red) + r(' b ', red) + r('C.') + r(' c ') + r('D.') + r(' d')));
  const q = s.sections[0].questions[0];
  expect(q.answer).toBe('B');
  expect(JSON.stringify(q.options)).not.toContain('color');
  expect(s.leak).toBe('inline');
  expect(q.flags.length).toBeGreaterThan(0);
});

test('công thức giữ cấu trúc, chỉ số trên dưới giữ nguyên', async () => {
  const f = '<m:oMath><m:f><m:num><m:r><m:t>x+1</m:t></m:r></m:num><m:den><m:r><m:t>2</m:t></m:r></m:den></m:f></m:oMath>';
  const s = await read(p(r('Câu 1. Tính ') + f + r(' và H') + r('2', '<w:vertAlign w:val="subscript"/>') + r('O')));
  const q = s.sections[0].questions[0];
  expect(q.stem).toContain('<mfrac>');
  expect(q.stem).toContain('H<sub>2</sub>O');
  expect(mathText(q.stem)).toContain('(x+1)/2');
});

test('phương án dàn trong bảng không viền', async () => {
  const cell = (t: string) => `<w:tc>${p(r(t))}</w:tc>`;
  const s = await read(p(r('Câu 1. X?')) + `<w:tbl><w:tr>${cell('A. a')}${cell('B. b')}</w:tr><w:tr>${cell('C. c')}${cell('D. d')}</w:tr></w:tbl>`);
  expect(s.sections[0].questions[0].options.map(o => o.html)).toEqual(['a', 'b', 'c', 'd']);
});

test('nội dung lạ trong file không thành HTML chạy được', async () => {
  const b = await parseDocx(await docx(p(r('Câu 1. &lt;img src=x onerror=alert(1)&gt;'))));
  expect(textOf(b[0].runs)).toContain('<img');
  expect((await read(p(r('Câu 1. &lt;img src=x onerror=alert(1)&gt;')))).sections[0].questions[0].stem).toContain('&lt;img');
});

test('định dạng số thứ tự', () => {
  expect([format(4, 'upperRoman'), format(28, 'lowerLetter'), format(3, 'decimal')]).toEqual(['IV', 'bb', '3']);
});
