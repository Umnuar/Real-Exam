/** Đọc phần đáp án in kèm trong file. Chỉ nhận dạng chắc chắn, còn lại để trống cho người dùng nhập. */
import { type Block, blocksHtml, mathText, plain, textOf } from './rich.ts';
import { normalizeEnglish, readTextKey, romanOf } from './english.ts';
import type { QType, Question, Section } from './types.ts';

/** Chỗ chưa điền trong file mẫu soạn đề (scripts/make-template.py). */
export const BLANK = /\[(?:Nội dung (?:câu hỏi|ý [a-d])|Phương án [A-D]|Hướng dẫn chấm|TÊN (?:TRƯỜNG|MÔN)[^\]]*|SCHOOL NAME|CLASS|Question|Sentence|Statement|Option [A-D]|Word|Passage|Topic|Marking guide|Transcript)\]/u;

interface Entry { sec: number | null; group: number; num: number; value: string }

const TF = '(?:Đúng|Sai|Đ|S|True|False|T|F)(?!\\p{L})';
const isTrue = (s: string) => /^(?:Đ|T)/iu.test(s);
const dequote = (s: string) => s.replace(/\s+/g, ' ').trim();

export function parseTf(s: string): string | null {
  const m = [...s.matchAll(new RegExp(`(?<!\\p{L})(?:([a-d])\\s*[).:\\-–]?\\s*)?(${TF})`, 'giu'))];
  if (m.length === 4) return m.map(x => (isTrue(x[2]) ? 'D' : 'S')).join('');
  const c = dequote(s).replace(/\s/g, '');
  return /^[ĐS]{4}$/.test(c) ? [...c].map(x => (x === 'Đ' ? 'D' : 'S')).join('') : null;
}

export function inlineAnswer(lines: string[], type: QType): string | null {
  const t = lines.join('\n');
  if (type === 'mcq') {
    const m = [...t.matchAll(/(?:Chọn(?:\s+đáp án)?|Đáp án(?:\s+đúng)?(?:\s+là)?)\s*[:.]?\s*([A-F])(?!\p{L})/giu)];
    return m.length ? m[m.length - 1][1].toUpperCase() : null;
  }
  if (type === 'tf') {
    const per = ['a', 'b', 'c', 'd'].map(k => new RegExp(`(?:^|\\s)${k}\\s*[).:]\\s*(?:.{0,300}?)(?<!\\p{L})(Đúng|Sai|Đ|S)(?!\\p{L})`, 'u').exec(t)?.[1]);
    return per.every(Boolean) ? per.map(x => (isTrue(x!) ? 'D' : 'S')).join('') : parseTf(t.replace(/^.*?(?:Đáp án)\s*:?/i, ''));
  }
  if (type === 'short') {
    const m = /(?:Đáp (?:án|số))\s*(?:là\s*)?[:.]?\s*([-−]?\d+(?:[.,]\d+)?(?:\/\d+)?)/iu.exec(t);
    return m ? m[1] : null;
  }
  return null;
}

const INT = /^(?:Câu\s*)?(\d{1,3})\s*[.:)]?$/iu;
const intOf = (s: string) => { const m = INT.exec(s.trim()); return m ? Number(m[1]) : null; };

const ROW_LABEL = /^(?:đáp(?:\s*án)?|đ\/?a|trả lời|chọn|[a-d]\s*[).]?)$/iu;

/** PDF không có ô bảng: hàng còn ô trống sẽ bị dồn lại, nên ghép đáp án với số câu theo vị trí cột. */
function alignColumns(blocks: Block[]): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const cells = blocks[i].cells ?? [];
    const lead = cells.length && intOf(cells[0].t) === null ? 1 : 0;
    const heads = cells.slice(lead);
    const nums = heads.map(c => intOf(c.t));
    if (heads.length < 2 || !nums.every((n, k) => n !== null && (k === 0 || n === nums[k - 1]! + 1))) { out.push(blocks[i]); continue; }
    const step = Math.min(...heads.slice(1).map((c, k) => c.x - heads[k].x));
    const rows: string[][] = [];
    let j = i + 1;
    for (; j < blocks.length; j++) {
      let vals = blocks[j].cells ?? [];
      const label = vals.length && ROW_LABEL.test(vals[0].t) && vals[0].x < heads[0].x - step / 2 ? vals[0].t : '';
      if (/^án$/iu.test(vals[0]?.t ?? '') && vals.length === 1 && rows.length) continue; // "Đáp án" bị ngắt thành hai dòng
      if (label) vals = vals.slice(1);
      else if (lead || rows.length || !vals.length || vals.every(v => intOf(v.t) !== null)) break;
      const row = Array<string>(heads.length).fill('');
      const ok = vals.every(v => {
        const k = heads.reduce((b, h, n) => (Math.abs(h.x - v.x) < Math.abs(heads[b].x - v.x) ? n : b), 0);
        if (Math.abs(heads[k].x - v.x) > step / 2 || row[k]) return false;
        row[k] = v.t;
        return true;
      });
      if (!ok) break;
      rows.push(lead ? [label, ...row] : row);
    }
    if (!rows.length) { out.push(blocks[i]); continue; }
    out.push({ ...blocks[i], cells: undefined, table: [cells.map(c => c.t), ...rows] });
    i = j - 1;
  }
  return out;
}

export function readKey(input: Block[]): Entry[] {
  const blocks = alignColumns(input);
  const out: Entry[] = [];
  let sec: number | null = null, group = 0, last = 0;
  const partial = new Map<number, string[]>();
  const add = (num: number, value: string) => {
    if (num <= last) group++;
    last = num;
    out.push({ sec, group, num, value: dequote(value) });
  };
  const rows = (table: string[][]) => {
    for (let r = 0; r < table.length; r++) {
      const row = table[r].map(c => c.trim());
      const ints = row.map(intOf);
      const lead = ints[0] === null ? 1 : 0;
      if (row.length - lead >= 2 && ints.slice(lead).every(x => x !== null)) {
        // Hàng số câu, các hàng dưới là đáp án (hoặc ý a, b, c, d).
        const heads = ints.slice(lead) as number[];
        partial.clear();
        let k = r + 1;
        const vals: string[][] = [];
        while (k < table.length && !(table[k].slice(lead).length >= 2 && table[k].slice(lead).every(c => intOf(c) !== null) && vals.length)) {
          if (table[k].length !== row.length) break;
          vals.push(table[k].map(c => c.trim()));
          if (lead === 0 || !/^[a-d]\s*[).]?$/i.test(vals[0][0])) { k++; break; }
          k++;
        }
        if (vals.length) heads.forEach((n, c) => {
          const v = vals.map(x => x[c + lead]);
          if (v.some(Boolean)) add(n, v.length > 1 ? v.join(' ') : v[0]);
        });
        r = k - 1;
        continue;
      }
      const cells = row.filter(Boolean);
      const n0 = cells.length > 1 ? intOf(cells[0]) : null;
      if (n0 !== null) {
        const rest = cells.slice(1);
        if (rest.length === 4 && rest.every(c => new RegExp(`^(?:[a-d]\\s*[).:]?\\s*)?${TF}$`, 'iu').test(c))) add(n0, rest.join(' '));
        else if (rest.length % 2 === 1 && rest.length > 1 && rest.every((c, i) => (i % 2 === 1) === (intOf(c) !== null) || i % 2 === 0)) {
          for (let i = 0; i < cells.length; i += 2) add(intOf(cells[i])!, cells[i + 1]);
        } else add(n0, rest[0]);
        continue;
      }
      for (const c of cells) line(c);
    }
  };
  // Các hàng đang chờ ghép bảng đứng trước dòng này nên phải ghi trước, nếu không thứ tự phần bị đảo.
  const line = (t: string): boolean => {
    const push = (n: number, v: string) => { flush(); add(n, v); };
    const pair = /(?:Câu\s*)?(\d{1,3})\s*[.:\-–)]?\s*([A-F])(?![\p{L}\d])/giu;
    if (/\d/.test(t) && !t.replace(pair, '').replace(/[\s,;|.\t]/g, '')) {
      for (const m of t.matchAll(pair)) push(Number(m[1]), m[2].toUpperCase());
      return true;
    }
    const m = /^\s*(?:Câu\s*)?(\d{1,3})\s*[.:)\-–]\s*(.+)$/isu.exec(t);
    if (m) {
      const tf = parseTf(m[2]);
      if (tf && m[2].length < 80) { push(Number(m[1]), m[2]); return true; }
      if (/^[-−]?\d+(?:[.,]\d+)?(?:\/\d+)?\s*\.?$/.test(m[2].trim())) { push(Number(m[1]), m[2].replace(/\.\s*$/, '')); return true; }
    }
    return false;
  };

  let loose: string[][] = [];
  const flush = () => { const t = loose; loose = []; if (t.length) rows(t); };
  let current: number | null = null;
  for (const b of blocks) {
    const t = textOf(b.runs);
    const p = /(?:PHẦN|Phần|PART)\s+([IVX]+|\d)(?![\p{L}\d])/u.exec(t);
    if (p && !b.table) { flush(); sec = roman(p[1]) - 1; last = 0; group++; current = null; }
    if (b.table) { flush(); rows(b.table); continue; }
    if (p) continue;
    if (line(t)) continue;
    const tokens = t.trim().split(/\s+/).filter(Boolean);
    const joined = /^(?:Câu|Đáp|ĐA|Đ\/A)/i.test(t.trim()) ? [tokens.filter(x => !/^\d+$|^[A-D]$|^(?:Đ|S)$/.test(x)).join(' '), ...tokens.filter(x => /^\d+$|^[A-D]$|^(?:Đ|S)$/.test(x))] : tokens;
    if (joined.length >= 3 && joined.slice(1).every(x => x.length <= 6)) { loose.push(joined); continue; }
    flush();
    const c = /^\s*Câu\s*(\d{1,3})/iu.exec(t);
    if (c) current = Number(c[1]);
    const pick = /(?:Chọn|Đáp án(?:\s+đúng)?(?:\s+là)?)\s*(?:đáp án\s*)?[:.]?\s*([A-F])(?!\p{L})/iu.exec(t);
    if (pick && current !== null) { add(current, pick[1].toUpperCase()); current = null; }
  }
  flush();
  return out;
}

function roman(s: string): number {
  if (/^\d/.test(s)) return Number(s);
  const v: Record<string, number> = { I: 1, V: 5, X: 10 };
  return [...s].reduce((n, c, i, a) => n + (v[a[i + 1]] > v[c] ? -v[c] : v[c]), 0);
}

export function normalizeAnswer(q: Question, raw: string): string | null {
  if (q.en) return normalizeEnglish(q, raw);
  if (q.type === 'mcq') return /^[A-F]$/i.test(raw) && q.options.some(o => o.key === raw.toUpperCase()) ? raw.toUpperCase() : null;
  if (q.type === 'tf') return parseTf(raw);
  if (q.type === 'short') return raw && !/^[A-F]$/.test(raw) ? raw : null;
  return null;
}

export function applyKey(blocks: Block[], sections: Section[], source: 'file' | 'user' = 'file'): number {
  let filled = 0;
  const done = new Set<Question>();
  const entries = readKey(blocks);
  const all = sections.flatMap(s => s.questions);
  const unique = new Set(all.map(q => q.num)).size === all.length;
  const withQ = sections.filter(s => s.questions.length);
  const groups = [...new Set(entries.map(e => e.group))];
  // Đề có thể bỏ bớt phần mà giữ nguyên tên "PHẦN III", nên ưu tiên khớp theo tên thay vì thứ tự.
  const names = sections.map(s => { const m = /^\s*(?:PHẦN|PART)\s+([IVX]+|\d)(?![\p{L}\d])/iu.exec(plain(s.title)); return m ? roman(m[1].toUpperCase()) - 1 : null; });
  const named = names.every(n => n !== null) && new Set(names).size === names.length;
  if (all.some(q => q.en)) {
    const words = readTextKey(alignColumns(blocks));
    const order = [...new Set(words.map(e => e.group))], romans = sections.map(s => romanOf(s.title));
    for (const e of words) {
      const k = e.roman ? romans.indexOf(e.roman) : -1;
      const pool = unique ? all : k >= 0 && romans.lastIndexOf(e.roman) === k ? sections[k].questions : order.length === withQ.length ? withQ[order.indexOf(e.group)].questions : [];
      const q = pool.find(x => x.num === e.num);
      if (!q?.en || (q.answer && source === 'file')) continue;
      const v = normalizeEnglish(q, e.value);
      if (v) { if (!done.has(q)) filled++; done.add(q); q.answer = v; q.answerSource = source; }
    }
  }
  for (const e of entries) {
    let pool: Question[];
    if (e.sec !== null) pool = sections[named ? names.indexOf(e.sec) : e.sec]?.questions ?? [];
    else if (unique) pool = all;
    else pool = withQ[groups.indexOf(e.group)]?.questions ?? [];
    const q = pool.find(x => x.num === e.num);
    // Đáp án chữ tiếng Anh đã đọc ở trên; cách đọc bảng số ở đây chỉ lấy được từ đầu tiên.
    if (!q || done.has(q) || (q.en && q.type === 'short') || (q.answer && source === 'file')) continue;
    const v = normalizeAnswer(q, e.value);
    if (v) { q.answer = v; q.answerSource = source; filled++; }
  }
  if (source === 'user') return filled;

  /* Hướng dẫn chấm của câu tự luận: gom chữ từ "Câu n" tới câu kế tiếp. */
  const essays = all.filter(q => q.type === 'essay' && !q.answer);
  if (!essays.length) return filled;
  if (essays.some(q => q.en)) {
    // Hướng dẫn chấm bài viết nằm dưới đúng số mục trong phần đáp án.
    const heads = blocks.map(b => (b.table ? null : /^\s*(?:(?:PART|SECTION|PHẦN)\s+)?([IVX]{1,5})\s*(?:[.):–-]|$)/i.exec(textOf(b.runs))?.[1] ?? null));
    for (const s of sections) {
      const q = s.questions.length === 1 ? s.questions[0] : null, r = romanOf(s.title);
      const at = q?.en && q.type === 'essay' && !q.answer && r ? heads.indexOf(r) : -1;
      if (at < 0) continue;
      const next = heads.findIndex((h, i) => i > at && h);
      const bs = blocks.slice(at, next < 0 ? undefined : next);
      if (bs.some(b => BLANK.test(textOf(b.runs))) || !textOf(bs.flatMap(b => b.runs)).replace(/^\s*(?:(?:PART|SECTION|PHẦN)\s+)?[IVX]+\s*[.):–-]?/i, '').trim()) continue;
      q!.solution = blocksHtml(bs); q!.answer = mathText(q!.solution); q!.answerSource = 'file'; filled++;
    }
    return filled;
  }
  const firstEssay = blocks.findIndex(b => /TỰ LUẬN/iu.test(textOf(b.runs)) && !b.table);
  const from = Math.max(0, firstEssay);
  if (firstEssay < 0 && all.some(q => q.type !== 'essay') && !unique) return filled;
  let cur: Question | null = null;
  const found = new Map<Question, Block[]>();
  for (const b of blocks.slice(from)) {
    const t = b.table ? '' : textOf(b.runs);
    const m = /^\s*(?:(?:Câu|Bài)\s*)?(\d{1,3})(?=\s*[.:)(])/iu.exec(t);
    if (m) cur = essays.find(q => q.num === Number(m[1])) ?? cur;
    // Bảng hướng dẫn chấm kiểu Câu | Nội dung | Điểm: giữ cả bảng cho mọi câu nó nhắc tới.
    const targets = b.table ? essays.filter(q => b.table!.some(r => intOf(r[0] ?? '') === q.num)) : [];
    for (const q of targets.length ? targets : cur ? [cur] : []) found.set(q, [...(found.get(q) ?? []), b]);
  }
  for (const [q, bs] of found) {
    if (bs.some(b => BLANK.test(textOf(b.runs)))) continue;
    q.solution = blocksHtml(bs);
    q.answer = mathText(q.solution);
    q.answerSource = 'file';
  }
  return filled;
}
