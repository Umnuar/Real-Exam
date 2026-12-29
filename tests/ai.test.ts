import { expect, test } from 'vitest';
import { pickJson, sumGrade } from '../worker/src/grade.ts';
import { checkPack } from '../src/lib/share.ts';

test('web tự cộng điểm từng ý và không vượt điểm tối đa', () => {
  const y = (...d: number[]) => ({ y: d.map(diem => ({ ten: 'ý', diem })), nhan_xet: 'ổn' });
  expect(sumGrade(pickJson('```json\n' + JSON.stringify(y(0.25, 0.25, 0)) + '\n```'), 1).score).toBe(0.5);
  expect(sumGrade(y(0.1, 0.2), 1).score).toBe(0.3);
  expect(sumGrade(y(2, 3), 1).score).toBe(1);
  expect(sumGrade(y(-1, 0.5), 1).score).toBe(0.5);
  for (const bad of [{}, { y: [] }, { y: [{ diem: '1' }] }]) expect(() => sumGrade(bad, 1)).toThrow();
  expect(() => pickJson('không có gì')).toThrow();
});

const pack = (over: any = {}) => ({
  v: 1,
  exam: { id: 'e', title: 'T', header: '', footer: '', fileName: 'a.docx', kind: 'docx', warnings: [], sections: [{ id: 's1', title: '', intro: '', tfScale: [], questions: [{ id: 'q', label: 'Câu 1.', stem: 'x', answer: '', type: 'essay', options: [], flags: [], points: 1 }] }] },
  attempt: { id: 'a', examId: 'e', questionIds: ['q'], answers: { q: 'bài' }, photos: {}, startedAt: 1, submittedAt: 2, manual: { q: 1 }, ai: { q: { score: 1, feedback: '' } }, ...over },
});
test('mở bài gửi chấm: bỏ điểm tự luận có sẵn, từ chối ảnh lạ', () => {
  expect(checkPack(pack()).attempt).toMatchObject({ manual: {}, ai: {}, answers: { q: 'bài' } });
  expect(checkPack(pack({ photos: { q: ['data:image/jpeg;base64,AAAA'] } })).attempt.photos.q).toHaveLength(1);
  for (const p of ['data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'javascript:alert(1)', 'https://x.vn/a.jpg'])
    expect(() => checkPack(pack({ photos: { q: [p] } }))).toThrow();
  expect(() => checkPack(pack({ submittedAt: null }))).toThrow();
  expect(() => checkPack({})).toThrow();
});
