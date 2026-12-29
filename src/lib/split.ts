/** Tách file chứa nhiều đề (nhiều mã đề, tuyển tập đề) thành từng đề. Không chắc thì để nguyên một đề. */
import { type Block, textOf } from './rich.ts';

export interface Part { from: number; to: number; code: string | null; /** Đáp án của đề này nằm ở phần chung cuối file. */ key?: Block[]; warning?: string }

const NAME = '(?:MÃ ĐỀ|ĐỀ|KỲ THI|KÌ THI|KIỂM TRA|BÀI KIỂM TRA|BÀI THI|(?:ENGLISH |PRACTICE |MOCK )?TEST|EXAM)(?!\\p{L})|(?:Mã đề|Đề(?: thi| kiểm tra| ôn| luyện| tự luyện| minh ho[ạa]| minh họa| số| tham khảo)?)(?!\\p{L}).*\\d';
const TITLE = new RegExp(`(?:^[\\s\\-–—*.=]*|\\t\\s*)(?:${NAME})`, 'u');
const TITLE_CELL = /MÃ ĐỀ|Mã đề|ĐỀ THI|ĐỀ KIỂM TRA|KỲ THI|KÌ THI|KIỂM TRA|ĐỀ SỐ/u;
const ABOVE = /^\s*(?:SỞ|TRƯỜNG|PHÒNG|BỘ|UBND|CỤM|LIÊN TRƯỜNG|KỲ THI|KÌ THI|ĐỀ|NĂM HỌC)(?!\p{L})/u;
const KEY = /(?<!CÓ )(?:ĐÁP\s*ÁN|HƯỚNG\s+DẪN\s+(?:GIẢI|CHẤM)|LỜI\s+GIẢI|ANSWER\s+KEYS?)(?!\p{L})|^\s*(?:Bảng đáp án|Đáp án(?: đề| mã|\s*$)|Hướng dẫn (?:giải|chấm)|Lời giải (?:đề|chi tiết))/u;
const CODE = /(?:SỐ|MÃ ĐỀ(?: THI)?|ĐỀ|TEST|Số|số|Mã đề(?: thi)?|mã đề(?: thi)?|Đề|đề)\s*[-–:.]?\s*(\d{1,4})(?![\d,.]*\d)(?!\s*(?:phút|điểm|câu))/gu;
const END = /^[\s\-–—_.*=]*(?:HẾT|Hết|THE END|END)[\s\-–—_.*=]*$/;
const Q_WORD = /^\s*(?:Câu|Bài|Question)\s*(?:hỏi\s*)?(\d{1,3})(?!\d)/iu;

const textIn = (b: Block) => (b.table ? b.table.map(r => r.join('\t')).join('\n') : textOf(b.runs));
export const codeOf = (t: string) => [...t.matchAll(CODE)].pop()?.[1].replace(/^0+(?=\d)/, '') ?? null;
const isTitle = (b: Block, t: string) => !KEY.test(t) && (b.table ? b.table.length <= 4 && t.length < 600 && TITLE_CELL.test(t) : t.length < 160 && TITLE.test(t) && !Q_WORD.test(t));
const isKey = (b: Block, t: string) => !b.table && t.length < 130 && KEY.test(t) && !Q_WORD.test(t);

export function splitExams(blocks: Block[]): Part[] {
  const texts = blocks.map(textIn);
  const whole: Part[] = [{ from: 0, to: blocks.length, code: null }];
  const words = texts.filter(t => Q_WORD.test(t)).length > 1;
  const qAt = texts.map(t => Number((words ? Q_WORD : /^\s*(\d{1,3})\s*[.)]\s*(?=\S)/).exec(t)?.[1] ?? 0));

  const starts: number[] = [];
  let asked = true;
  blocks.forEach((b, i) => {
    if (qAt[i]) asked = true;
    else if (asked && isTitle(b, texts[i])) { starts.push(i); asked = false; }
  });
  if (starts.length < 2) return whole;

  const parts: Part[] = [];
  const used = new Set<string>();
  for (const [k, from] of starts.entries()) {
    const to = starts[k + 1] ?? blocks.length;
    const first = qAt.findIndex((n, i) => n > 0 && i >= from && i < to);
    const code = first < 0 ? null : codeOf(texts.slice(from, first).join('\n'));
    const opts = texts.slice(from, to).filter(t => /^\s*A\s*[.)]\s*\S/.test(t)).length;
    const nums = new Set(qAt.slice(from, to).filter(Boolean)).size;
    const closed = k > 0 && texts.slice(Math.max(0, from - 6), from).some(t => END.test(t));
    const ok = first >= 0 && qAt[first] === 1 && !(code && used.has(code)) && !texts.slice(from, first).some((t, i) => isKey(blocks[from + i], t))
      && (opts >= 3 || (closed && nums >= 2));
    if (ok) {
      let at = k ? from : 0;
      while (at > 0 && !END.test(texts[at - 1]) && !qAt[at - 1] && (ABOVE.test(texts[at - 1]) || !texts[at - 1].trim())) at--;
      if (parts.length) parts[parts.length - 1].to = at;
      parts.push({ from: at, to, code });
      if (code) used.add(code);
    } else if (parts.length) parts[parts.length - 1].to = to;
    else if (nums >= 3) return whole;
  }
  if (parts.length < 2) return whole;
  shareKey(blocks, texts, qAt, parts);
  return parts;
}

/** Đáp án của mọi đề gom ở cuối file: chia theo tên đề hoặc theo cột mã đề, không đoán. */
function shareKey(blocks: Block[], texts: string[], qAt: number[], parts: Part[]) {
  const last = parts[parts.length - 1];
  const firstQ = qAt.findIndex((n, i) => i >= last.from && n > 0);
  let at = texts.findIndex((t, i) => i > firstQ && i < last.to && (END.test(t) || isKey(blocks[i], t)));
  if (at < 0) return;
  if (END.test(texts[at])) at++;
  const zone = blocks.slice(at, last.to), codes = new Set(parts.map(p => p.code).filter(Boolean) as string[]);
  if (!zone.some((b, i) => textIn(b).trim() && (isKey(b, texts[at + i]) || b.table || b.cells))) return;

  const found = new Map<string, Block[]>();
  let cur: string | null = null;
  zone.forEach((b, i) => {
    const t = texts[at + i], c = !b.table && t.length < 130 && !Q_WORD.test(t) ? codeOf(t) : null;
    if (c && codes.has(c)) { cur = c; if (!found.has(c)) found.set(c, []); } else if (cur) found.get(cur)!.push(b);
  });
  const own = found.size === 1 && last.code !== null && found.has(last.code);
  if (own) return;
  const byColumn = found.size ? null : columns(zone, codes);
  const got = found.size ? found : byColumn;
  if (got) {
    last.to = at;
    for (const p of parts) if (p.code && got.has(p.code)) p.key = got.get(p.code);
    return;
  }
  // Đề nào cũng có đáp án ngay sau thì phần cuối là của đề cuối; còn lại thì không biết của ai.
  if (!zone.some((b, i) => isKey(b, texts[at + i]))) return;
  if (parts.slice(0, -1).some(p => blocks.slice(p.from, p.to).some((b, i) => isKey(b, texts[p.from + i])))) return;
  last.to = at;
  for (const p of parts) p.warning = 'Cuối file có đáp án nhưng không ghi rõ của đề nào nên web chưa dùng. Hãy dán đáp án của đề này vào ô “Nhập nhanh đáp án”.';
}

/** Bảng "Câu | 101 | 102 | 103", mỗi hàng một câu. */
function columns(zone: Block[], codes: Set<string>): Map<string, Block[]> | null {
  const out = new Map<string, Block[]>([...codes].map(c => [c, []]));
  const num = (s: string) => codeOf(s) ?? /^\s*0*(\d{1,4})\s*$/.exec(s)?.[1] ?? '';
  const row = (n: string, v: string): Block => ({ runs: [{ t: `${n}. ${v}` }], brk: true });
  let hit = false;
  let heads: { code: string; x: number }[] = [], pdf = false;
  for (const b of zone) {
    const rows = b.table ? b.table.map(r => r.map((t, x) => ({ t: t.trim(), x }))) : b.cells ? [b.cells] : [];
    if (!rows.length) { for (const l of out.values()) l.push(b); continue; }
    for (const r of rows) {
      const h = r.map(c => ({ code: num(c.t), x: c.x })).filter(c => codes.has(c.code));
      if (h.length >= 2 && h.length >= r.length - 1) { heads = h; pdf = !b.table; hit = true; continue; }
      const n = /^(?:Câu\s*)?(\d{1,3})\s*[.:)]?$/iu.exec(r[0]?.t ?? '')?.[1];
      if (!heads.length || !n) { if (!b.table) for (const l of out.values()) l.push(b); continue; }
      const gap = Math.min(...heads.slice(1).map((c, i) => c.x - heads[i].x)) / 2;
      for (const c of r.slice(1)) {
        const to = heads.find(q => (pdf ? Math.abs(q.x - c.x) < gap : q.x === c.x));
        if (to && c.t) out.get(to.code)!.push(row(n, c.t));
      }
    }
  }
  return hit ? out : null;
}

/** Tên riêng cho từng đề, để danh sách không có hai đề trùng tên. */
export function nameParts(titles: string[], parts: Part[]): string[] {
  const named = titles.map((t, i) => (parts[i].code && !new RegExp(`(?<!\\d)0*${parts[i].code}(?!\\d)`).test(t) ? `${t} – Đề ${parts[i].code}` : t));
  return named.map((t, i) => (named.indexOf(t) !== i || named.lastIndexOf(t) !== i ? `${t} (${i + 1})` : t));
}
