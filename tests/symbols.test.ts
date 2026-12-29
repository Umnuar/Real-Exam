import { expect, test } from 'vitest';
import { parseDocx } from '../src/lib/docx.ts';
import { eqToMathml } from '../src/lib/eqField.ts';
import { textOf } from '../src/lib/rich.ts';
import { docx, p, r } from './helpers.ts';

const html = async (body: string) => {
  const [b] = await parseDocx(await docx(p(body)));
  return { t: textOf(b.runs), h: b.runs.map(x => x.html ?? '').join(''), flags: b.flags ?? [] };
};
const sym = (c: string) => r(c, '<w:rFonts w:ascii="Symbol" w:hAnsi="Symbol"/>');
const fld = (code: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r>${code}<w:r><w:fldChar w:fldCharType="separate"/></w:r>${r('kết quả cũ')}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
const ins = (t: string, pr = '') => `<w:r>${pr}<w:instrText xml:space="preserve">${t}</w:instrText></w:r>`;

test('phông Symbol đổi đúng chữ Hy Lạp và không báo nhầm', async () => {
  const x = await html(['h', 'n', 'x', 'L', 'l', 'W'].map(sym).join('') + '<w:r><w:sym w:font="Symbol" w:char="F0A3"/></w:r>');
  expect(x.t).toBe('ηνξΛλΩ≤');
  expect(x.flags).toEqual([]);
});

test('trường EQ thành công thức, có cờ soát và không lặp kết quả cũ', async () => {
  const x = await html(r('Tính ') + fld(ins(' EQ \\f(1;2)') + ins('+\\r(3;8) ')) + r(' là'));
  expect(x.h).toContain('<mfrac><mrow><mn>1</mn></mrow><mrow><mn>2</mn></mrow></mfrac>');
  expect(x.h).toContain('<mroot><mrow><mn>8</mn></mrow><mrow><mn>3</mn></mrow></mroot>');
  expect(x.t).not.toContain('kết quả cũ');
  expect(x.flags.join()).toContain('EQ');
});

test('trường khác EQ giữ nguyên kết quả', async () => {
  expect((await html(fld(ins(' PAGE ')))).t).toBe('kết quả cũ');
});

test('trường EQ: hệ phương trình, vectơ, số thập phân có dấu phẩy', () => {
  const he = eqToMathml('EQ \\b\\lc\\{(\\a\\al(x+y=3;x-y=1))');
  expect(he.match(/<mtr>/g)).toHaveLength(2);
  expect(he).toContain('{');
  expect(eqToMathml('EQ \\o(\\s\\up8(→);AB)')).toContain('<mover accent="true">');
  expect(eqToMathml('EQ \\f(1,5;2)')).toContain('<mn>1,5</mn>');
});

test('ℝ, mũ góc, mũi tên phản ứng trong công thức Word', async () => {
  const m = (t: string, pr = '') => `<m:r>${pr && `<m:rPr>${pr}</m:rPr>`}<m:t>${t}</m:t></m:r>`;
  const x = await html(`<m:oMath>${m('R', '<m:scr m:val="double-struck"/>')}<m:acc><m:accPr><m:chr m:val="&#x302;"/></m:accPr><m:e>${m('ABC')}</m:e></m:acc><m:groupChr><m:groupChrPr><m:chr m:val="→"/></m:groupChrPr><m:e>${m('t')}</m:e></m:groupChr></m:oMath>`);
  expect(x.h).toContain('ℝ');
  expect(x.h).toContain('\u0302</mo></mover>');
  expect(x.h).toMatch(/<mover><mo[^>]*>⟶/);
});
