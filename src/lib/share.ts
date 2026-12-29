/** Gói một bài đã nộp thành file để người chấm mở trên máy khác. */
import JSZip from 'jszip';
import { getAttempt, getExam, getFiles, saveAttempt, saveExam, saveFiles, uid } from './store.ts';
import type { Attempt, Exam } from './types.ts';

export async function packAttempt(e: Exam, a: Attempt, by: string): Promise<Blob> {
  const f = await getFiles(e.id);
  const z = new JSZip();
  // Điểm tự luận do máy học sinh ghi thì không gửi đi, người chấm chấm lại từ đầu.
  z.file('bai.json', JSON.stringify({ v: 1, exam: e, attempt: { ...a, by, manual: {}, ai: {} }, pages: f?.pages.map(p => ({ w: p.w, h: p.h })) ?? [] }));
  if (f) {
    z.file('de', f.file);
    f.pages.forEach((p, i) => z.file(`trang/${i}`, p.blob));
  }
  return z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

const BAD = 'File bài làm bị hỏng hoặc không phải do Real Exam tạo.';
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/** File đến từ máy khác nên không tin: ảnh phải là JPEG, điểm tự luận trong file bị bỏ. */
export function checkPack(d: any): { exam: Exam; attempt: Attempt } {
  const e = d?.exam, a = d?.attempt;
  const str = (...v: unknown[]) => v.every(x => typeof x === 'string');
  if (d?.v !== 1 || !isObj(e) || !isObj(a) || !str(e.id, e.title, e.header, e.footer, e.fileName, a.id) || !Array.isArray(e.sections) || !Array.isArray(e.warnings) || !['pdf', 'docx'].includes(e.kind)
    || !e.sections.every((s: any) => isObj(s) && str(s.id, s.title, s.intro) && Array.isArray(s.tfScale) && Array.isArray(s.questions)
      && s.questions.every((q: any) => isObj(q) && str(q.id, q.stem, q.answer, q.label) && ['mcq', 'tf', 'short', 'essay'].includes(q.type) && Array.isArray(q.options) && Array.isArray(q.flags) && Number.isFinite(q.points)))
    || a.examId !== e.id || !Number.isFinite(a.startedAt) || !Number.isFinite(a.submittedAt) || !Array.isArray(a.questionIds)
    || !isObj(a.answers) || !str(...Object.values(a.answers)) || !isObj(a.photos)
    || !Object.values(a.photos).every(l => Array.isArray(l) && l.every(p => typeof p === 'string' && PHOTO.test(p)))) throw new Error(BAD);
  return { exam: e as Exam, attempt: { ...a, by: String(a.by ?? '').slice(0, 80), marked: {}, manual: {}, ai: {} } as Attempt };
}

export async function openAttempt(file: Blob): Promise<string> {
  const z = await JSZip.loadAsync(await file.arrayBuffer()).catch(() => { throw new Error(BAD); });
  const raw = await z.file('bai.json')?.async('string');
  let d: any;
  try { d = JSON.parse(raw ?? ''); } catch { throw new Error(BAD); }
  const { exam, attempt } = checkPack(d);
  // Đã mở bài này rồi thì vào lại bản đang chấm, không ghi đè điểm.
  if (await getAttempt(attempt.id)) return attempt.id;
  const have = await getExam(exam.id);
  if (!have || JSON.stringify(have) !== JSON.stringify(exam)) {
    if (have) attempt.examId = exam.id = uid();
    const de = await z.file('de')?.async('blob');
    const pages = await Promise.all((Array.isArray(d.pages) ? d.pages : []).map(async (p: any, i: number) => {
      const b = await z.file(`trang/${i}`)?.async('arraybuffer');
      if (!b) throw new Error(BAD);
      return { blob: new Blob([b], { type: 'image/webp' }), w: Number(p?.w) || 1, h: Number(p?.h) || 1 };
    }));
    if (!de) throw new Error(BAD);
    await saveFiles(exam.id, { file: de, pages });
    await saveExam(exam);
  }
  await saveAttempt(attempt);
  return attempt.id;
}
