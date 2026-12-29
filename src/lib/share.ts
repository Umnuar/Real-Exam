/** Gói một bài đã nộp thành file để người chấm mở trên máy khác. */
import JSZip from 'jszip';
import { getAttempt, getAudio, getExam, getFiles, saveAttempt, saveAudio, saveExam, saveFiles, uid } from './store.ts';
import type { Attempt, Exam, ExamFiles } from './types.ts';

const sizes = (f?: ExamFiles) => f?.pages.map(p => ({ w: p.w, h: p.h })) ?? [];
function putFiles(z: JSZip, f?: ExamFiles) {
  if (!f) return;
  z.file('de', f.file);
  f.pages.forEach((p, i) => z.file(`trang/${i}`, p.blob));
}

export async function packAttempt(e: Exam, a: Attempt, by: string): Promise<Blob> {
  const f = await getFiles(e.id);
  const z = new JSZip();
  // Điểm tự luận do máy học sinh ghi thì không gửi đi, người chấm chấm lại từ đầu.
  z.file('bai.json', JSON.stringify({ v: 1, exam: e, attempt: { ...a, by, manual: {}, ai: {} }, pages: sizes(f) }));
  putFiles(z, f);
  return z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

const BAD = 'File bài làm bị hỏng hoặc không phải do Real Exam tạo.';
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

const str = (...v: unknown[]) => v.every(x => typeof x === 'string');
const isExam = (e: any): e is Exam => isObj(e) && str(e.id, e.title, e.header, e.footer, e.fileName) && Array.isArray(e.sections) && Array.isArray(e.warnings) && ['pdf', 'docx'].includes(e.kind)
  && e.sections.every((s: any) => isObj(s) && str(s.id, s.title, s.intro) && Array.isArray(s.tfScale) && Array.isArray(s.questions)
    && s.questions.every((q: any) => isObj(q) && str(q.id, q.stem, q.answer, q.label) && ['mcq', 'tf', 'short', 'essay'].includes(q.type) && Array.isArray(q.options) && Array.isArray(q.flags) && Number.isFinite(q.points)));

/** File đến từ máy khác nên không tin: ảnh phải là JPEG, điểm tự luận trong file bị bỏ. */
export function checkPack(d: any): { exam: Exam; attempt: Attempt } {
  const e = d?.exam, a = d?.attempt;
  if (d?.v !== 1 || !isExam(e) || !isObj(a) || !str(a.id)
    || a.examId !== e.id || !Number.isFinite(a.startedAt) || !Number.isFinite(a.submittedAt) || !Array.isArray(a.questionIds)
    || !isObj(a.answers) || !str(...Object.values(a.answers)) || !isObj(a.photos)
    || !Object.values(a.photos).every(l => Array.isArray(l) && l.every(p => typeof p === 'string' && PHOTO.test(p)))) throw new Error(BAD);
  return { exam: e, attempt: { ...a, by: String(a.by ?? '').slice(0, 80), marked: {}, manual: {}, ai: {} } as Attempt };
}

async function takeFiles(z: JSZip, sizes: unknown, bad: string): Promise<ExamFiles> {
  const pages = await Promise.all((Array.isArray(sizes) ? sizes : []).map(async (p: any, i: number) => {
    const b = await z.file(`trang/${i}`)?.async('arraybuffer');
    if (!b) throw new Error(bad);
    return { blob: new Blob([b], { type: 'image/webp' }), w: Number(p?.w) || 1, h: Number(p?.h) || 1 };
  }));
  const file = await z.file('de')?.async('blob');
  if (!file) throw new Error(bad);
  return { file, pages };
}

/** Gói đề đã soát để đăng: đủ đề gốc, ảnh trang và file nghe. */
export async function packExam(e: Exam): Promise<Blob> {
  const f = await getFiles(e.id), audio = e.listen?.mode === 'audio' ? await getAudio(e.id) ?? [] : [];
  const { published, online, ...exam } = e;
  const z = new JSZip();
  z.file('de.json', JSON.stringify({ v: 1, exam, pages: sizes(f), audio: audio.map(b => b.type) }));
  putFiles(z, f);
  audio.forEach((b, i) => z.file(`nghe/${i}`, b));
  return z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

const BAD_EXAM = 'Đề tải về bị hỏng. Hãy thử lại.';
export async function readExam(file: Blob, id: string, at: number): Promise<{ exam: Exam; files: ExamFiles; audio: Blob[] }> {
  const z = await JSZip.loadAsync(await file.arrayBuffer()).catch(() => { throw new Error(BAD_EXAM); });
  let d: any;
  try { d = JSON.parse(await z.file('de.json')?.async('string') ?? ''); } catch { throw new Error(BAD_EXAM); }
  if (d?.v !== 1 || !isExam(d.exam)) throw new Error(BAD_EXAM);
  const audio = await Promise.all((Array.isArray(d.audio) ? d.audio : []).map(async (t: unknown, i: number) => {
    const b = await z.file(`nghe/${i}`)?.async('arraybuffer');
    if (!b) throw new Error(BAD_EXAM);
    return new Blob([b], { type: typeof t === 'string' && t.startsWith('audio/') ? t : 'audio/mpeg' });
  }));
  return { exam: { ...d.exam, id, ready: true, online: at, published: undefined }, files: await takeFiles(z, d.pages, BAD_EXAM), audio };
}
export async function keepExam({ exam, files, audio }: Awaited<ReturnType<typeof readExam>>): Promise<Exam> {
  await saveFiles(exam.id, files);
  if (audio.length) await saveAudio(exam.id, audio);
  await saveExam(exam);
  return exam;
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
    await saveFiles(exam.id, await takeFiles(z, d.pages, BAD));
    await saveExam(exam);
  }
  await saveAttempt(attempt);
  return attempt.id;
}
