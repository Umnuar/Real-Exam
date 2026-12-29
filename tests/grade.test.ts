import { expect, test } from 'vitest';
import { DEFAULT_TF, markQuestion, shortMatches, summarize } from '../src/lib/grade.ts';
import type { Attempt, Exam, Question, Section } from '../src/lib/types.ts';
import { buildLines, stripMargins } from '../src/lib/pdfLines.ts';
import { textOf } from '../src/lib/rich.ts';

const q = (o: Partial<Question>): Question => ({ id: 'q', num: 1, label: 'Câu 1', type: 'mcq', stem: '', options: ['A', 'B', 'C', 'D'].map(key => ({ key, html: '' })), display: 'text', points: 1, pointsFromFile: true, answer: '', flags: [], reviewed: false, ...o });
const sec = (questions: Question[]): Section => ({ id: 's', title: '', intro: '', type: null, questions, tfScale: DEFAULT_TF });
const att = (o: Partial<Attempt>): Attempt => ({ id: 'a', examId: 'e', questionIds: ['q'], retry: false, answers: {}, photos: {}, marked: {}, startedAt: 0, deadline: null, submittedAt: 1, manual: {}, ai: {}, ...o });

test('đáp số: dấu phẩy, dấu chấm, phân số, dấu trừ', () => {
  for (const [a, b] of [['12.5', '12,5'], ['12,50', '12,5'], ['1/2', '0,5'], ['−3', '-3'], ['7', '6;7'], [' Hà  Nội ', 'hà nội']]) expect(shortMatches(a, b), `${a} ~ ${b}`).toBe(true);
  for (const [a, b] of [['12,6', '12,5'], ['', '0'], ['abc', '5']]) expect(shortMatches(a, b)).toBe(false);
});

test('đúng/sai theo thang 0,1 0,25 0,5 1', () => {
  const x = q({ type: 'tf', answer: 'DDSS' }), s = sec([x]);
  const score = (v: string) => markQuestion(x, s, att({ answers: { q: v } })).score;
  expect(['SSDD', 'DSDD', 'DDDD', 'DDSD', 'DDSS', 'DD??'].map(score)).toEqual([0, 0.1, 0.25, 0.5, 1, 0.25]);
  expect(markQuestion(x, s, att({ answers: { q: '????' } })).status).toBe('blank');
});

test('thiếu đáp án thì không chấm, tự luận chờ người chấm', () => {
  const x = q({ id: 'a' }), y = q({ id: 'b', type: 'essay', options: [], points: 3 }), z = q({ id: 'c', answer: 'B', answerSource: 'ai' });
  const e = { sections: [sec([x, y, z])] } as Exam;
  const a = att({ questionIds: ['a', 'b', 'c'], answers: { a: 'A', b: 'bài', c: 'B' }, ai: { b: { score: 3, feedback: '' } } });
  expect(summarize(e, a)).toMatchObject({ score: 1, max: 5, nokey: 1, pending: 3, byAi: 1 });
  expect(summarize(e, { ...a, manual: { b: 2.5 } })).toMatchObject({ score: 3.5, pending: 0 });
});

test('PDF: phân số nằm trong cùng dòng, số trang bị bỏ', () => {
  const it = (t: string, x: number, base: number, h = 0.015) => ({ t, x, w: t.length * 0.008, base, h });
  const page = (k: number) => buildLines([it('Câu 1. Tính', 0.1, 0.2), it('5', 0.2, 0.192, 0.01), it('14', 0.2, 0.207, 0.01), it('A. x', 0.1, 0.23), it(`Trang ${k}/2`, 0.5, 0.96)], k - 1);
  const one = page(1);
  expect(one.map(b => textOf(b.runs))).toEqual(['Câu 1. Tính 514', 'A. x', 'Trang 1/2']);
  expect([one[0].complex, one[1].complex]).toEqual([true, false]);
  expect(stripMargins([one, page(2)]).lines).toHaveLength(4);
});
