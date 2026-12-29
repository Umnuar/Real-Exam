import type { Attempt, Exam } from './types.ts';
import { saveAttempt, uid } from './store.ts';

export async function startAttempt(exam: Exam, only?: string[]): Promise<string> {
  const now = Date.now();
  const a: Attempt = {
    id: uid(), examId: exam.id, retry: !!only,
    questionIds: only ?? exam.sections.filter(s => !(s.listening && exam.listen?.mode === 'skip')).flatMap(s => s.questions.map(q => q.id)),
    answers: {}, photos: {}, marked: {}, manual: {}, ai: {},
    startedAt: now, submittedAt: null,
    // Làm lại câu sai thì không tính giờ.
    deadline: !only && exam.minutes ? now + exam.minutes * 60000 : null,
  };
  await saveAttempt(a);
  return a.id;
}
