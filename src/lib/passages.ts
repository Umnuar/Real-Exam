/** Đoạn văn, bảng hay hình dùng chung cho nhiều câu liền nhau. */
import { plain } from './rich.ts';
import type { Crop, Exam, Question, Section } from './types.ts';

export interface Group { id: string; html: string; crops?: Crop[]; image: boolean; long: boolean; intro: boolean; qs: Question[] }

/** "…questions from 6 to 8" cho biết đoạn văn hết tác dụng ở câu nào. */
const lastOf = (t: string) => {
  const m = /(?:câu|questions?|blanks?|from)[^.\d]{0,40}(\d{1,3})\s*(?:to|đến|tới|-|–|and|và)\s*(?:câu\s*)?(\d{1,3})/i.exec(t.slice(0, 500));
  return m && Number(m[2]) > Number(m[1]) ? Number(m[2]) : Infinity;
};

export function groupsOf(s: Section): Group[] {
  const out: Group[] = [];
  let end = Infinity;
  const open = (id: string, html: string, crops: Crop[] | undefined, image: boolean, intro: boolean) => {
    const t = plain(html);
    end = lastOf(t);
    out.push({ id, html, crops, image: image && !!crops?.length, long: t.length > 400, intro, qs: [] });
  };
  const img = (q?: Question) => q?.display === 'image';
  open(s.id + '-0', s.intro, s.introCrops, !!s.introImage || (s.intro.length > 400 && s.questions.some(img)), true);
  for (const q of s.questions) {
    if (q.context || q.contextCrops?.length) open(q.id + '-0', q.context ?? '', q.contextCrops, !!q.contextImage || img(q), false);
    else if (q.num > end) open(q.id + '-0', '', undefined, false, false);
    out[out.length - 1].qs.push(q);
  }
  return out.filter(g => g.qs.length);
}

/** Câu kèm đủ tên phần, chỉ dẫn, đoạn văn và lời bài nghe để AI hiểu đề. */
export function withContext(e: Exam, q: Question): Question {
  const s = e.sections.find(x => x.questions.some(k => k.id === q.id));
  const g = s && groupsOf(s).find(x => x.qs.some(k => k.id === q.id));
  if (!s || !g) return q;
  const script = s.listening && e.script ? `<p>Lời bài nghe:</p><p>${e.script.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>` : '';
  return { ...q, context: [s.title && `<p>${s.title}</p>`, g.html, script].filter(Boolean).join(''), contextCrops: q.display === 'image' || g.image ? g.crops : undefined };
}

const GAP = /\((\d{1,3})\)((?:\s|<[^>]+>|&nbsp;)*)(?:_{2,}|…+|\.{3,})/g;
export const hasGaps = (html: string) => new RegExp(GAP.source).test(html);
/** Hiện phương án đã chọn ngay trong chỗ trống (1), (2)… của đoạn văn. Chữ của đề không đổi. */
export const fillGaps = (html: string, text: (n: number) => string | null) => html.replace(GAP, (all, n: string, mid: string) => {
  const v = text(Number(n));
  return v === null ? all : `<span class="gap${v ? ' on' : ''}" data-q="${n}">(${n})${mid}${v || '______'}</span>`;
});
