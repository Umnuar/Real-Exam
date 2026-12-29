import type { Pages } from './common.tsx';
import type { Crop, Question } from '../lib/types.ts';
import { mathText } from '../lib/rich.ts';
import { GRADER_URL } from '../config.ts';
import { aiSettings, directGrade, directSolve } from '../lib/aiDirect.ts';

let status: Promise<boolean> | null = null;
/** Khoá nhập trong trình duyệt được ưu tiên, sau đó mới tới máy chủ. */
export const aiEnabled = async () => !!aiSettings() || (status ??= fetch('/api/ai/status').then(r => r.json()).then(r => !!r.enabled).catch(() => false));

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (!r?.ok) throw new Error(j?.error ?? 'Không kết nối được máy chủ AI.');
  return j;
}

const load = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };

function paint(img: HTMLImageElement, sx: number, sy: number, sw: number, sh: number): string {
  const k = Math.min(1, 1500 / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

async function questionImages(q: Question, pages: Pages | null): Promise<string[]> {
  const out: string[] = [];
  const crops: Crop[] = [...(q.contextCrops ?? []), ...(q.crops ?? [])];
  if (crops.length && pages) {
    for (const c of crops) {
      const p = pages.pages[c.page];
      out.push(paint(await load(p.url), c.x0 * p.w, c.y0 * p.h, (c.x1 - c.x0) * p.w, (c.y1 - c.y0) * p.h));
    }
    return out;
  }
  const html = [q.context, q.stem, ...q.options.map(o => o.html), q.after].join('');
  for (const e of new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img')) {
    const i = await load(e.src);
    out.push(paint(i, 0, 0, i.naturalWidth, i.naturalHeight));
  }
  return out;
}

const questionText = (q: Question) => [q.context && mathText(q.context), `${q.label} ${mathText(q.stem)}`, ...q.options.map(o => `${o.key}. ${mathText(o.html)}`), q.after && mathText(q.after)].filter(Boolean).join('\n');

export async function solve(q: Question, pages: Pages | null) {
  const s = aiSettings(), b = { type: q.type, points: q.points, text: questionText(q), images: await questionImages(q, pages) };
  return s ? directSolve(s, b) : post<{ answer: string; explanation: string; confident: boolean }>('/api/ai/solve', b);
}

export async function suggestGrade(q: Question, pages: Pages | null, work: string, photos: string[]) {
  const s = aiSettings(), b = { points: q.points, text: questionText(q), images: await questionImages(q, pages), rubric: q.answer, work, photos };
  return s ? directGrade(s, b) : post<{ score: number; feedback: string }>('/api/ai/grade', b);
}

const CODE = 'real-exam-ma-lop';
export const classCode = () => localStorage.getItem(CODE) ?? '';
export const setClassCode = (c: string) => (c ? localStorage.setItem(CODE, c) : localStorage.removeItem(CODE));
export class WrongCode extends Error {}

async function grader<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(GRADER_URL.replace(/\/$/, '') + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-class-code': encodeURIComponent(classCode()) }, body: JSON.stringify(body) }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (r?.status === 401) throw new WrongCode(j?.error ?? 'Mã lớp không đúng.');
  if (!r?.ok) throw new Error(j?.error ?? 'Không kết nối được máy chủ chấm.');
  return j;
}
/** Máy chủ chưa có khoá hoặc mã lớp thì web coi như chưa có tự chấm. */
export const graderReady = () => fetch(GRADER_URL).then(r => r.json()).then(j => j.sanSang === true, () => false);
export const checkCode = () => grader('/ma-lop', {});
export const autoGrade = async (q: Question, pages: Pages | null, work: string, photos: string[]) =>
  grader<{ score: number; feedback: string }>('/cham', { points: q.points, text: questionText(q), images: await questionImages(q, pages), rubric: q.answer, work, photos });

export async function shrinkPhoto(f: File): Promise<string> {
  const url = URL.createObjectURL(f);
  try {
    const i = await load(url), k = Math.min(1, 1600 / Math.max(i.naturalWidth, i.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}
