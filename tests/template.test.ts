import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { expect, test } from 'vitest';
import { parseDocx } from '../src/lib/docx.ts';
import { segment } from '../src/lib/segment.ts';

const file = readFileSync('public/samples/mau-soan-de.docx');
const kids = (e: Element) => [...e.children];
const text = (e: Element) => [...e.getElementsByTagName('w:t')].map(t => t.textContent).join('');

/** Mở file mẫu, sửa như người soạn đề sửa trong Word, rồi đọc lại. */
async function read(edit: (body: Element) => void) {
  const z = await JSZip.loadAsync(file);
  const doc = new DOMParser().parseFromString(await z.file('word/document.xml')!.async('string'), 'application/xml');
  edit(kids(doc.documentElement)[0]);
  z.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  const b = await z.generateAsync({ type: 'arraybuffer' });
  return segment(await parseDocx({ arrayBuffer: async () => b } as Blob), { wrap: false, fileName: 'mau.docx' });
}
const KEY1 = 'ABCDABCDABCD', TF = ['ĐSĐS', 'SSĐĐ'], SHORT = ['12,5', '-3', '7', '2025'];
function fill(body: Element) {
  let n = 0;
  for (const t of body.getElementsByTagName('w:t')) t.textContent = t.textContent!.replace(/\[[^\]]+\]/, () => `chữ ${++n}`);
  const [a, b, c] = [...body.getElementsByTagName('w:tbl')];
  const cell = (tbl: Element, r: number, k: number, v: string) => {
    const p = tbl.getElementsByTagName('w:tr')[r].getElementsByTagName('w:tc')[k].getElementsByTagName('w:p')[0];
    const run = p.ownerDocument.createElementNS(p.namespaceURI, 'w:r'), t = p.ownerDocument.createElementNS(p.namespaceURI, 'w:t');
    t.textContent = v; run.append(t); p.append(run);
  };
  [...KEY1].forEach((v, i) => cell(a, i < 10 ? 1 : 3, (i % 10) + 1, v));
  TF.forEach((v, r) => [...v].forEach((x, i) => cell(b, r + 1, i + 1, x)));
  SHORT.forEach((v, i) => cell(c, 1, i + 1, v));
}
const all = (s: Awaited<ReturnType<typeof read>>) => s.sections.flatMap(x => x.questions);

test('điền đủ mẫu: đúng số câu, dạng, điểm, đáp án và không có gì phải soát', async () => {
  const s = await read(fill);
  expect(s.sections.map(x => [x.type, x.questions.length])).toEqual([['mcq', 12], ['tf', 2], ['short', 4], ['essay', 3]]);
  expect(all(s).flatMap(q => q.flags)).toEqual([]);
  expect(s.warnings).toEqual([]);
  expect(s.minutes).toBe(45);
  expect(s.leak).toBe('tail');
  expect(all(s).every(q => q.pointsFromFile)).toBe(true);
  expect(all(s).reduce((n, q) => n + q.points, 0)).toBeCloseTo(10);
  expect(s.sections[0].questions.map(q => q.answer).join('')).toBe(KEY1);
  expect(s.sections[1].questions.map(q => q.answer)).toEqual(['DSDS', 'SSDD']);
  expect(s.sections[2].questions.map(q => q.answer)).toEqual(SHORT);
  expect(s.sections[3].questions.every(q => q.answer)).toBe(true);
  expect(s.sections[0].questions.every(q => q.options.map(o => o.key).join('') === 'ABCD')).toBe(true);
});

test('mẫu chưa điền: mọi câu bị gắn cờ, không câu nào có đáp án', async () => {
  const s = await read(() => {});
  expect(all(s)).toHaveLength(21);
  expect(all(s).every(q => q.flags.length > 0 && !q.answer)).toBe(true);
  expect(s.warnings).toHaveLength(1);
});

test('xoá cả PHẦN II: đáp án PHẦN III vẫn vào đúng chỗ', async () => {
  const s = await read(body => {
    fill(body);
    let del = false;
    for (const e of kids(body)) {
      if (/^PHẦN II\./.test(text(e))) del = true;
      if (/^PHẦN III\./.test(text(e))) del = false;
      if (del) e.remove();
    }
  });
  expect(s.sections.map(x => x.type)).toEqual(['mcq', 'short', 'essay']);
  expect(s.sections[1].questions.map(q => q.answer)).toEqual(SHORT);
  expect(all(s).flatMap(q => q.flags)).toEqual([]);
});

test('chép thêm và xoá bớt câu: số câu tự nối tiếp', async () => {
  for (const [edit, n] of [[(q: Element[]) => q[0].before(...q.slice(0, 5).map(e => e.cloneNode(true) as Element)), 13], [(q: Element[]) => q.slice(0, 5).forEach(e => e.remove()), 11]] as const) {
    const s = await read(body => {
      fill(body);
      const from = kids(body).findIndex(e => /^PHẦN I\./.test(text(e))) + 1;
      edit(kids(body).slice(from, from + 5));
    });
    expect(all(s).flatMap(q => q.flags)).toEqual([]);
    expect(s.sections[0].questions.map(q => q.num)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  }
});
