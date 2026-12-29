/** Kho đề công khai trên máy chủ. Bài làm và điểm không gửi lên đây. */
import { GRADER_URL } from '../config.ts';
import { getExam } from './store.ts';
import { keepExam, readExam } from './share.ts';
import type { Exam } from './types.ts';

export interface Entry { id: string; title: string; count: number; points: number; minutes: number | null; size: number; at: number }

const URL_ = GRADER_URL.replace(/\/$/, '');
const CODE = 'real-exam-ma-dang';
export const publishCode = () => localStorage.getItem(CODE) ?? '';
export const setPublishCode = (c: string) => (c ? localStorage.setItem(CODE, c) : localStorage.removeItem(CODE));
const OFF = 'Không kết nối được kho đề. Hãy kiểm tra mạng rồi thử lại.';

async function call(path: string, method = 'GET', code = '', body?: unknown): Promise<Response> {
  const r = await fetch(URL_ + path, { method, ...(code && { headers: { 'x-publish-code': encodeURIComponent(code), ...(body !== undefined && { 'content-type': 'application/json' }) } }), ...(body !== undefined && { body: JSON.stringify(body) }) }).catch(() => { throw new Error(OFF); });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? OFF);
  return r;
}

export async function listOnline(): Promise<Entry[]> {
  const l = await (await call('/de')).json();
  if (!Array.isArray(l)) throw new Error(OFF);
  return l;
}
export const publishPost = (path: string, code: string, body?: unknown) => call(path, 'POST', code, body);
export const canVoice = () => call('/').then(r => r.json()).then(j => j.docGiong === true, () => false);
export const canPublish = () => call('/').then(r => r.json()).then(j => j.dangDe === true, () => false);
export const examLink = (id: string) => `${location.origin}${location.pathname}#/de/${id}`;
export const unpublish = (id: string, code: string) => call(`/de/${id}`, 'DELETE', code);
export const checkPublishCode = (code: string) => call('/ma-dang', 'POST', code);

export function upload(e: Exam, body: Blob, code: string, progress: (r: number) => void): Promise<number> {
  const qs = e.sections.filter(s => !(s.listening && e.listen?.mode === 'skip')).flatMap(s => s.questions);
  const meta = { title: e.title, count: qs.length, points: Math.round(qs.reduce((n, q) => n + q.points, 0) * 100) / 100, minutes: e.minutes };
  // fetch không báo được tiến độ tải lên.
  return new Promise((done, fail) => {
    const x = new XMLHttpRequest();
    x.open('PUT', `${URL_}/de/${e.id}`);
    x.responseType = 'json';
    for (const [k, v] of Object.entries({ 'content-type': 'application/octet-stream', 'x-publish-code': encodeURIComponent(code), 'x-meta': encodeURIComponent(JSON.stringify(meta)), 'x-size': String(body.size) })) x.setRequestHeader(k, v);
    x.upload.onprogress = p => progress(p.loaded / (p.total || 1));
    x.onload = () => (x.status === 200 && x.response?.at ? done(x.response.at) : fail(new Error(x.response?.error ?? OFF)));
    x.onerror = () => fail(new Error(OFF));
    x.send(body);
  });
}

/** Lấy đề về máy. Đã có đúng bản này thì dùng luôn; bản mới thay bản cũ nhưng giữ bài đã làm. */
export async function fetchExam(o: Entry, progress: (r: number) => void): Promise<Exam> {
  const have = await getExam(o.id);
  // Chính máy đã đăng đề thì giữ bản đang có.
  if (have && (!have.online || have.online === o.at)) return have;
  const r = await call(`/de/${o.id}`);
  const parts: BlobPart[] = [];
  let got = 0;
  const reader = r.body!.getReader();
  for (;;) {
    const { done, value } = await reader.read().catch(() => { throw new Error(OFF); });
    if (done) break;
    parts.push(value);
    got += value.length;
    progress(got / (o.size || 1));
  }
  return keepExam(await readExam(new Blob(parts), o.id, o.at));
}
