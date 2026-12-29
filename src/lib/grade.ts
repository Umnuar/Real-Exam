import { matchesEnglish } from './english.ts';
import type { Attempt, Exam, Question, Section } from './types.ts';

export type Status = 'correct' | 'partial' | 'wrong' | 'blank' | 'nokey' | 'pending';
export interface Mark { status: Status; score: number | null; max: number; /** Điểm AI chấm tạm, chưa có người chốt. */ temp?: boolean }

export const DEFAULT_TF = [0.1, 0.25, 0.5, 1];

export function parseNumber(s: string): number | null {
  const t = s.replace(/[−–]/g, '-').replace(/\s+/g, '').replace(',', '.');
  const m = /^([+-]?\d*\.?\d+)(?:\/(\d*\.?\d+))?$/.exec(t.replace(/\.$/, ''));
  if (!m) return null;
  const v = Number(m[1]) / (m[2] ? Number(m[2]) : 1);
  return Number.isFinite(v) ? v : null;
}

export function shortMatches(given: string, key: string): boolean {
  const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  const g = parseNumber(given);
  return key.split(';').map(k => k.trim()).filter(Boolean).some(k => {
    const n = parseNumber(k);
    return n !== null && g !== null ? Math.abs(n - g) < 1e-9 : norm(k) === norm(given);
  });
}

const tfComplete = (a: string, n: number) => a.length === n && /^[DS]+$/.test(a);

export function hasKey(q: Question): boolean {
  if (q.type === 'essay') return true;
  if (q.type === 'tf') return q.options.length > 0 && tfComplete(q.answer, q.options.length);
  if (q.type === 'mcq') return q.options.some(o => o.key === q.answer);
  return q.answer.trim() !== '';
}

/** Câu cần người hoặc AI chấm khi không khớp sẵn đáp án. */
export const byHand = (q: Question) => q.type === 'essay' || (q.type === 'short' && !!q.open);
export const shortOk = (q: Question, v: string) => shortMatches(v, q.answer) || (!!q.en && matchesEnglish(v, q.answer, q.stem));

export function isAnswered(q: Question, a: Attempt): boolean {
  const v = a.answers[q.id] ?? '';
  if (q.type === 'essay') return v.trim() !== '' || (a.photos[q.id]?.length ?? 0) > 0;
  if (q.type === 'tf') return tfComplete(v, q.options.length);
  return v.trim() !== '';
}

const round = (n: number) => Math.round(n * 1e4) / 1e4;

export function markQuestion(q: Question, s: Section, a: Attempt): Mark {
  const max = q.points;
  const v = a.answers[q.id] ?? '';
  if (byHand(q)) {
    // Đúng một trong các đáp án cho sẵn thì khỏi chờ ai chấm.
    if (q.type === 'short' && a.manual[q.id] === undefined && v.trim() && q.answer && shortOk(q, v)) return { status: 'correct', score: max, max };
    const temp = a.manual[q.id] === undefined && a.ai[q.id]?.auto;
    const m = temp ? Math.min(max, a.ai[q.id].score) : a.manual[q.id];
    if (m !== undefined) return { status: m >= max ? 'correct' : m > 0 ? 'partial' : 'wrong', score: m, max, ...(temp && { temp }) };
    return isAnswered(q, a) ? { status: 'pending', score: null, max } : { status: 'blank', score: 0, max };
  }
  if (!hasKey(q)) return { status: 'nokey', score: null, max };
  if (!/[^?\s]/.test(v)) return { status: 'blank', score: 0, max };
  if (q.type === 'tf') {
    const n = q.options.length;
    const right = [...q.answer].filter((c, i) => c === v[i]).length;
    // Thang của đề viết cho 4 ý. Câu có số ý khác thì chia đều.
    const ratio = right === 0 ? 0 : n === 4 ? s.tfScale[right - 1] : right / n;
    return { status: right === n ? 'correct' : right ? 'partial' : 'wrong', score: round(max * ratio), max };
  }
  const ok = q.type === 'mcq' ? v === q.answer : shortOk(q, v);
  return { status: ok ? 'correct' : 'wrong', score: ok ? max : 0, max };
}

export function summarize(exam: Exam, a: Attempt) {
  const ids = new Set(a.questionIds);
  const sections = exam.sections.map(s => {
    const rows = s.questions.filter(q => ids.has(q.id)).map(q => ({ q, s, mark: markQuestion(q, s, a) }));
    return { section: s, rows, ...totals(rows) };
  }).filter(x => x.rows.length);
  const rows = sections.flatMap(x => x.rows);
  return { sections, rows, ...totals(rows) };
}

function totals(rows: { q: Question; mark: Mark }[]) {
  const sum = (f: (r: { q: Question; mark: Mark }) => number) => round(rows.reduce((n, r) => n + f(r), 0));
  return {
    score: sum(r => r.mark.score ?? 0),
    max: sum(r => r.mark.max),
    pending: sum(r => (r.mark.status === 'pending' ? r.mark.max : 0)),
    temp: sum(r => (r.mark.temp ? r.mark.score! : 0)),
    tempCount: rows.filter(r => r.mark.temp).length,
    nokey: sum(r => (r.mark.status === 'nokey' ? r.mark.max : 0)),
    byAi: sum(r => (r.q.type !== 'essay' && r.q.answerSource === 'ai' && r.mark.status !== 'nokey' ? r.mark.max : 0)),
  };
}

export const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
