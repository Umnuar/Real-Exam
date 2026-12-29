/** Tách các dòng của đề thành phần và câu. Không thêm, bớt hay đổi thứ tự nội dung:
 *  thứ gì không hiểu thì giữ nguyên tại chỗ và gắn cờ để người dùng soát. */
import { type Block, type Run, ATOM, blocksHtml, mathText, plain, slice, textOf, toHtml, trimRuns } from './rich.ts';
import type { Leak, Option, QType, Question, Section } from './types.ts';
import { DEFAULT_TF } from './grade.ts';
import { BLANK, applyKey, inlineAnswer } from './answerKey.ts';
import { KEY_HEAD_EN, SCRIPT_HEAD, SOLUTION_EN, isEnglish, isEnglishHeading, isInstruction, isListening, isPartHead, isSingleWriting, kindOf, numberedHead, normalizeEnglish, tfnOptions } from './english.ts';

export type Range = { from: number; to: number };
export interface Segmented {
  title: string; header: string; footer: string; minutes: number | null;
  sections: Section[]; warnings: string[]; leak: Leak;
  tail: number | null;
  script?: string;
  ranges: { header: Range; intro: Map<string, Range>; context: Map<string, Range>; question: Map<string, Range> };
}

const Q_WORD = /^\s*(?:Câu|Bài|Question)\s*(?:hỏi\s*)?(\d{1,3})(?!\d)(?!\s*(?:,|và|đến|tới|to|and|-|–)\s*(?:câu\s*|question\s*)?\d)\s*(?:[.:)\]\-–]\s*|(?=[([])|$|(?=\s*[\p{Lu}\d\uFFFC]))/iu;
const Q_NUM = /^\s*(\d{1,3})\s*[.)]\s*(?=\S)/;
const Q_NUM_ALONE = /^\s*(\d{1,3})\s*[.)]\s*$/;

const H_PART = /^\s*(?:PHẦN|Phần|PART|Part|SECTION|Section)\s+(?:[IVX]+|\d|[A-E])(?=\s*[.:\-–(]|\s*$|\s+\p{Lu})/u;
const H_KIND = /^\s*(?:(?:[IVX]+|[A-E]|\d)\s*[.\-–:)/]+\s*)?(?:PHẦN\s+)?(?:CÂU\s+(?:HỎI\s+)?)?(?:TRẮC NGHIỆM|TỰ LUẬN|ĐỌC\s*[-–]?\s*HIỂU|LÀM VĂN|VIẾT|TRẢ LỜI NGẮN|ĐÚNG\s*[-–/]?\s*SAI)(?!\p{L})/u;
const CONTEXT = /^\s*(?:(?:Đọc|Read|Mark|Listen|Choose|Look at|Dựa vào|Căn cứ|Sử dụng|Dùng|Cho|Xét|Theo|Quan sát)\b.*(?:câu|questions?|following|sau đây|dưới đây|answer sheet)|(?:Từ\s+)?(?:Câu|Questions?)\s*\d+\s*(?:,|và|đến|to|and|-|–))/iu;
const CONTEXT_STRICT = /(?:trả lời|làm|cho|answer|from|indicate).*(?:câu|questions?)[^.]*\d+\s*(?:,|và|đến|tới|to|and|-|–)\s*(?:câu\s*|question\s*)?\d+/iu;
const SOLUTION = /^\s*(?:(?:Lời giải|Hướng dẫn giải|Giải chi tiết|Hướng dẫn chấm)(?!\p{L})|(?:Đáp án|Đáp số|ĐÁP ÁN|Chọn(?: đáp án)?)\s*(?:đúng\s*)?(?:là\s*)?[:.]?\s*(?:[A-F](?![\p{L}])|[-−]?\d))/iu;
const END = /^[\s\-–—_.*=]*(?:HẾT|Hết|THE END|END)[\s\-–—_.*=]*$/;
const KEY_HEAD = /^[\s\-–—.*]*(?:PHẦN\s+)?(?:BẢNG\s+)?(?:ĐÁP\s*ÁN|HƯỚNG\s+DẪN\s+(?:GIẢI|CHẤM)|LỜI\s+GIẢI|ANSWER\s+KEYS?)(?!\p{L})/iu;

export const isHeading = (t: string) => t.length < 500 && (H_PART.test(t) || H_KIND.test(t));

export function typeFrom(t: string): QType | null {
  if (/đúng\s*(?:\/|hoặc|hay|,|-|–|và)?\s*sai|true\s*(?:\/|or)\s*false/i.test(t)) return 'tf';
  if (/trả lời ngắn|điền (?:đáp|kết quả)|ghi (?:đáp|kết quả)|short answer/i.test(t)) return 'short';
  if (/tự luận|làm văn|đọc\s*[-–]?\s*hiểu(?! .*[A-D]\b)|^\s*(?:[IVX]+|[A-E])[.\s]+VIẾT/i.test(t)) return 'essay';
  if (/trắc nghiệm|nhiều (?:phương án|lựa chọn)|chọn một phương án|multiple/i.test(t)) return 'mcq';
  return null;
}

const num = (s: string) => Number(s.replace(',', '.'));
const PTS = /[([]\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|points?|pts?|marks?)\s*[)\]]/giu;
export const pointsIn = (t: string) => [...t.matchAll(PTS)].map(m => num(m[1]));

function qMatch(t: string, numeric: boolean, expected: number): { n: number; len: number } | null {
  const m = Q_WORD.exec(t);
  if (m) return { n: Number(m[1]), len: m[0].length };
  if (numeric) {
    const k = Q_NUM.exec(t) ?? Q_NUM_ALONE.exec(t);
    // Đánh số trần dễ lẫn với liệt kê trong câu, nên chỉ nhận khi nối tiếp nhau.
    if (k && Number(k[1]) === expected) return { n: expected, len: k[0].length };
  }
  return null;
}

interface Opt { key: string; keyRuns: Run[]; parts: Block[] }

/** Tách phương án theo đúng thứ tự khoá, kể cả khi nhiều phương án nằm chung một dòng. */
export function splitOptions(body: Block[], keys: string[], wrap: boolean, sep = '.):'): { stem: Block[]; opts: Opt[]; after: Block[] } | null {
  const stem: Block[] = [], opts: Opt[] = [], after: Block[] = [];
  const find = (t: string, from: number, k: number) => {
    const m = new RegExp(`(^|[\\s${ATOM}${k ? ".;)" : ""}])(${keys[k]})\\s*[${sep}](?=[\\s\\S]|$)`).exec(t.slice(from));
    return m ? { at: from + m.index + m[1].length, end: from + m.index + m[0].length } : null;
  };
  for (const bl of body) {
    const t = textOf(bl.runs);
    let pos = 0, first = true;
    while (opts.length < keys.length) {
      const k = opts.length;
      const m = find(t, pos, k);
      if (!m) break;
      const lineStart = t.slice(0, m.at).trim() === '';
      if (k === 0 && !lineStart && !(find(t, m.end, 1) && (keys.length < 3 || find(t, m.end, 2)))) break;
      if (k > 0 && first && !lineStart && t.slice(0, m.at).trim().length > 0 && !wrap && bl.brk) {
        // Đoạn mới của Word mở đầu bằng chữ khác thì không phải dòng phương án.
        break;
      }
      const before = trimRuns(slice(bl.runs, pos, m.at));
      if (before.length) (k === 0 ? stem : opts[k - 1].parts).push({ ...bl, runs: before, brk: first && bl.brk });
      opts.push({ key: keys[k], keyRuns: slice(bl.runs, m.at, m.at + 1), parts: [] });
      pos = m.end;
      first = false;
    }
    const rest = trimRuns(slice(bl.runs, pos));
    if (!rest.length) continue;
    const b = { ...bl, runs: rest, brk: first ? bl.brk : false };
    if (!opts.length) stem.push(b);
    else if (!first || !after.length && !(opts.length >= 4 && first && (bl.table || !wrap || textOf(rest).trim() === ATOM))) opts[opts.length - 1].parts.push(b);
    else after.push(b);
  }
  return opts.length >= 2 ? { stem, opts, after } : null;
}

const inlineHtml = (bs: Block[]) => {
  const h = blocksHtml(bs);
  return h.startsWith('<p>') && h.indexOf('<p>', 3) < 0 && h.endsWith('</p>') ? h.slice(3, -4) : h;
};

/** Người ra đề hay đánh dấu đáp án bằng tô nền, đổi màu hoặc gạch chân chữ cái. */
function markedKeys(opts: Opt[]): { keys: Set<string>; attr: 'hl' | 'color' | 'u' } | null {
  for (const attr of ['hl', 'color', 'u'] as const) {
    const val = (o: Opt) => String(o.keyRuns[0]?.[attr] ?? '');
    const on = opts.filter(o => val(o));
    if (!on.length) continue;
    if (on.length < opts.length) return { keys: new Set(on.map(o => o.key)), attr };
    if (attr !== 'color') continue;
    // Mọi chữ cái đều có màu: chỉ tính khi đúng một chữ khác màu còn lại.
    const odd = opts.filter(o => opts.filter(p => val(p) === val(o)).length === 1);
    if (odd.length === 1 && opts.length > 2) return { keys: new Set([odd[0].key]), attr };
  }
  return null;
}

export function segment(input: Block[], opt: { wrap: boolean; fileName: string; key?: Block[] }): Segmented {
  const blocks = input;
  const texts = blocks.map(b => textOf(b.runs));
  const warnings: string[] = [];

  const wordCount = texts.filter(t => Q_WORD.test(t)).length;
  const en = isEnglish(texts);
  const keyHead = (t: string) => KEY_HEAD.test(t) || (en && (KEY_HEAD_EN.test(t) || (t.trim().length < 90 && SCRIPT_HEAD.test(t))));
  const heading = (t: string) => isHeading(t) || (en && isEnglishHeading(t));

  /* 1. Điểm kết thúc đề: dòng HẾT hoặc tiêu đề bảng đáp án. */
  let end = blocks.length, tail: number | null = null, footerTo = blocks.length;
  {
    let last = 0, seen = 0;
    const keyHeads = texts.filter(t => keyHead(t) && t.trim().length < 90).length;
    for (let i = 0; i < blocks.length; i++) {
      const t = texts[i];
      if (seen && END.test(t)) { end = i; footerTo = blocks.length; break; }
      if (seen && t.trim().length < 90 && en && SCRIPT_HEAD.test(t)) { end = i; tail = i; break; }
      if (seen && t.trim().length < 90 && keyHead(t) && !SOLUTION_VALUE.test(t)) {
        const next = nextNumber(texts, i + 1, wordCount < 2);
        const upper = t === t.toUpperCase();
        if (next !== last + 1 && (upper || keyHeads === 1)) { end = i; tail = i; break; }
      }
      const q = qMatch(t, wordCount < 2, last + 1);
      if (q) { last = q.n; seen++; }
    }
    if (tail === null && end < blocks.length) {
      for (let i = end + 1; i < blocks.length; i++) {
        if (keyHead(texts[i]) || Q_WORD.test(texts[i]) || heading(texts[i])) { tail = i; break; }
      }
      if (tail !== null) footerTo = tail;
    } else footerTo = end;
  }
  let other = false;
  if (tail !== null) {
    const extra = texts.slice(tail).filter(t => /^\s*A\s*[.)]\s*\S/.test(t)).length;
    if (extra >= 5) warnings.push('Sau chữ “HẾT” còn nhiều câu hỏi nữa. File có thể chứa nhiều mã đề, web chỉ lấy đề đầu tiên.');
    // Phần sau là đề khác chứ không phải đáp án: đừng lấy câu hỏi của nó làm đáp án.
    other = extra >= 5 && !texts.slice(tail).some(keyHead);
  }

  /* 2. Chia phần. */
  const sections: { titleBlocks: Block[]; introFrom: number; from: number; to: number }[] = [];
  let headerTo = end;
  {
    let cur: (typeof sections)[number] | null = null;
    let expected = 1, hasQ = false, lastQ = 0;
    const kindNow = () => (cur ? kindOf(cur.titleBlocks.map(b => textOf(b.runs)).join(' ')) : null);
    for (let i = 0; i < end; i++) {
      const t = texts[i];
      const head = en ? numberedHead(blocks[i + 1] && !blocks[i + 1].brk && !Q_NUM.test(texts[i + 1]) ? `${t} ${texts[i + 1]}` : t) : null;
      const named = !!head && (head.num === null || texts.slice(i + 1, i + 4).some(x => { const n = Number(/^\s*(\d{1,3})\s*[.)]/.exec(x)?.[1] ?? 0); return n === 1 || n === lastQ + 1 && n !== head.num! + 1; }));
      const q0 = named ? null : qMatch(t, en || wordCount < 2, expected) ?? (en ? qMatch(t, true, lastQ + 1) : null);
      // Đề không đánh số mục: lời chỉ dẫn đổi sang dạng bài khác thì mở phần mới.
      const kind = en && !q0 && blocks[i].brk && isInstruction(t) ? kindOf(t) : null;
      const turn = kind !== null && (cur ? hasQ && kind !== (kindNow() ?? 'mcq') : kind !== 'mcq');
      if (en && !cur && !turn && !heading(t) && !q0 && blocks[i].brk && isInstruction(t)) {
        headerTo = i;
        cur = { titleBlocks: [], introFrom: i, from: i, to: end };
        sections.push(cur);
        continue;
      }
      if ((heading(t) && !(en && q0) || named || turn) && !blocks[i].table) {
        if (cur && !hasQ && !(en && kindNow() === 'essay')) cur.titleBlocks.push(blocks[i]);
        else {
          if (cur) cur.to = i;
          if (!cur) headerTo = i;
          cur = { titleBlocks: [blocks[i]], introFrom: i, from: i, to: end };
          sections.push(cur);
          hasQ = false;
        }
        // PDF: tiêu đề dài bị ngắt sang dòng sau thì vẫn là tiêu đề.
        while (opt.wrap && i + 1 < end && !blocks[i + 1].brk && !Q_WORD.test(texts[i + 1]) && !(en && (Q_NUM.test(texts[i + 1]) || heading(texts[i + 1]) || isInstruction(texts[i + 1]) || pointsIn(texts[i]).length))) cur!.titleBlocks.push(blocks[++i]);
        expected = 1;
        continue;
      }
      const q = q0;
      if (q) {
        lastQ = q.n;
        if (!cur) {
          headerTo = i;
          cur = { titleBlocks: [], introFrom: i, from: i, to: end };
          sections.push(cur);
        }
        hasQ = true;
        expected = q.n + 1;
      }
    }
  }

  /* 3. Tách câu trong từng phần. */
  const ranges: Segmented['ranges'] = {
    header: { from: 0, to: headerTo }, intro: new Map(), context: new Map(), question: new Map(),
  };
  let leak: Leak = tail !== null ? 'tail' : 'none';
  const headerText = texts.slice(0, headerTo).join('\n');
  const out: Section[] = [];
  let globalLast = 0;

  let partListening = false;

  sections.forEach((sec, si) => {
    const sid = `s${si + 1}`;
    const titleText = sec.titleBlocks.map(b => textOf(b.runs)).join(' ');
    const titleSet = new Set(sec.titleBlocks);
    const wordy = texts.slice(sec.from, sec.to).some(t => Q_WORD.test(t));
    const starts: { i: number; n: number; len: number }[] = [];
    let exp: number | null = null;
    for (let i = sec.from; i < sec.to; i++) {
      if (titleSet.has(blocks[i])) continue;
      let q = qMatch(texts[i], !wordy, exp ?? 1);
      if (!q && !wordy && exp === null) q = qMatch(texts[i], true, globalLast + 1);
      if (q) { starts.push({ i, ...q }); exp = q.n + 1; }
    }
    const kind = en ? kindOf(titleText) ?? kindOf(texts[sec.introFrom + sec.titleBlocks.length] ?? '') : null;
    if (kind === 'essay' && starts[0]?.n === 1 && globalLast > 1 && isSingleWriting(titleText)) starts.length = 0;
    if (starts.length) globalLast = starts[starts.length - 1].n;
    const firstQ = starts[0]?.i ?? sec.to;
    const introBlocks = blocks.slice(sec.introFrom, firstQ).filter(b => !titleSet.has(b));
    const introText = introBlocks.map(b => textOf(b.runs)).join('\n');
    if (firstQ > sec.introFrom) ranges.intro.set(sid, { from: sec.introFrom, to: firstQ });
    const secType: QType | null = en ? (kind === 'tfn' ? 'mcq' : kind === 'open' ? 'short' : kind) : typeFrom(titleText) ?? typeFrom(introText.slice(0, 600));
    const part = sec.titleBlocks.map(b => textOf(b.runs)).filter(isPartHead);
    if (part.length) partListening = part.some(isListening);
    const listening = en && (partListening || isListening(titleText) || introText.split('\n').slice(0, 1).some(t => isInstruction(t) && isListening(t)));

    const questions: Question[] = [];
    let pending: { from: number; to: number } | null = null;

    starts.forEach((st, k) => {
      const stop = starts[k + 1]?.i ?? sec.to;
      const id = `${sid}q${k + 1}`;
      const flags = new Set<string>();
      const head: Block = { ...blocks[st.i], runs: trimRuns(slice(blocks[st.i].runs, st.len)), brk: true };
      const label = texts[st.i].slice(0, st.len).trim();
      let body: Block[] = [head, ...blocks.slice(st.i + 1, stop)];
      let qEnd = stop;

      // Ngữ liệu cho các câu sau nằm ở cuối câu này.
      let ctx: { from: number; to: number } | null = null;
      let optSeen = 0;
      for (let j = 1; j < body.length; j++) {
        const t = textOf(body[j].runs);
        if (/^\s*[A-D]\s*[.)]/.test(t) || /\sD\s*[.)]/.test(t)) { optSeen = j; continue; }
        const loose = optSeen > 0 && (CONTEXT.test(t) || (en && body[j].brk && isInstruction(t)));
        if ((loose || CONTEXT_STRICT.test(t)) && k + 1 < starts.length) {
          ctx = { from: st.i + j, to: stop };
          body = body.slice(0, j);
          qEnd = st.i + j;
          break;
        }
      }

      // Lời giải in kèm ngay dưới câu.
      let solution: Block[] = [];
      const sol = body.findIndex((b, j) => j > 0 && (SOLUTION.test(textOf(b.runs)) || (en && SOLUTION_EN.test(textOf(b.runs)))));
      if (sol > 0) {
        solution = body.slice(sol);
        body = body.slice(0, sol);
        qEnd = Math.min(qEnd, st.i + sol);
        leak = 'inline';
      }

      // Hội thoại "A: … B: …" không phải phương án khi đã có dãy "A. B. C.".
      const AF = ['A', 'B', 'C', 'D', 'E', 'F'];
      const upper = (en ? splitOptions(body, AF, opt.wrap, '.)') : null) ?? (kind === 'open' ? null : splitOptions(body, AF, opt.wrap));
      const lower = splitOptions(body, ['a', 'b', 'c', 'd', 'e', 'f'], opt.wrap);
      const bodyText = body.map(b => textOf(b.runs)).join('\n');
      let type: QType;
      const fixed = !en || upper ? null : kind === 'tfn' ? tfnOptions(titleText + ' ' + introText)
        // Bài tìm lỗi: các phương án A, B, C, D nằm ngay trong câu.
        : /\(\s*A\s*\)[\s\S]*\(\s*B\s*\)[\s\S]*\(\s*C\s*\)/.test(bodyText) || /^\s*A\s+B\s+C(?:\s+D)?\s*$/m.test(bodyText) ? ['A', 'B', 'C', 'D'].slice(0, /\(\s*D\s*\)|C\s+D\s*$/m.test(bodyText) ? 4 : 3).map(key => ({ key, html: '' })) : null;
      if (en) type = kind === 'essay' ? 'essay' : upper || fixed ? 'mcq' : secType ?? 'short';
      else if (secType === 'tf' && lower) type = 'tf';
      else if (secType === 'essay') type = 'essay';
      else if (upper && secType !== 'short') type = 'mcq';
      else if (lower && (typeFrom(bodyText) === 'tf' || typeFrom(introText) === 'tf')) type = 'tf';
      else if (secType) type = secType;
      else type = typeFrom(bodyText) === 'essay' ? 'essay' : 'short';

      const split = type === 'mcq' ? upper : type === 'tf' ? lower : null;
      let answer = '', answerSource: Question['answerSource'];
      let options: Option[] = [];
      if (split) {
        const mk = markedKeys(split.opts);
        if (mk && (type === 'tf' || mk.keys.size === 1)) {
          answer = type === 'mcq' ? [...mk.keys][0] : split.opts.map(o => (mk.keys.has(o.key) ? 'D' : 'S')).join('');
          answerSource = 'file';
          leak = 'inline';
          flags.add('Đáp án suy ra từ chữ tô màu hoặc gạch chân trong file');
          // Bỏ dấu đáp án khỏi bản làm bài.
          for (const o of split.opts) if (mk.keys.has(o.key))
            for (const p of o.parts) p.runs = p.runs.map(r => ({ ...r, [mk.attr]: undefined }));
        }
        options = split.opts.map(o => ({ key: o.key, html: inlineHtml(o.parts) }));
        if (options.some(o => !o.html)) flags.add('Có phương án bị trống');
      } else if (fixed) options = fixed;
      else if (type === 'mcq' || type === 'tf') {
        flags.add(type === 'mcq' ? 'Không tách được các phương án A, B, C, D' : 'Không tách được các ý a, b, c, d');
        options = (type === 'mcq' ? ['A', 'B', 'C', 'D'] : ['a', 'b', 'c', 'd']).map(key => ({ key, html: '' }));
      }
      for (const b of body) for (const f of b.flags ?? []) flags.add(f);
      const stem = blocksHtml(split ? split.stem : body);
      // Câu phát âm, trọng âm, điền vào đoạn văn chỉ có phương án, không có lời dẫn.
      if (!plain(stem) && !/<img|<math/.test(stem) && !(en && split)) flags.add('Không đọc được nội dung câu');
      if (BLANK.test(bodyText)) flags.add('Câu này còn chỗ chưa điền trong file mẫu');
      if (/[\uE000-\uF8FF\uFFFD]/.test(bodyText)) flags.add('Có ký tự lạ, thường là công thức đọc sai');

      if (solution.length) {
        const a = inlineAnswer(solution.map(b => textOf(b.runs)), type);
        if (a) { answer = a; answerSource = 'file'; }
        else if (en && split) {
          const v = /^\s*(?:Answer|Key)\s*:\s*([A-F])(?!\p{L})/iu.exec(textOf(solution[0].runs))?.[1];
          if (v) { answer = v.toUpperCase(); answerSource = 'file'; }
        }
      }

      const labelPts = /^\s*[([]\s*\d/.test(textOf(head.runs)) ? pointsIn(textOf(head.runs)).slice(0, 1) : [];
      const pts = labelPts.length ? labelPts : pointsIn(bodyText);
      const total = pts.reduce((x, y) => x + y, 0);

      const q: Question = {
        id, num: st.n, label, type, stem, options, display: 'text',
        after: split?.after.length ? blocksHtml(split.after) : undefined,
        points: total, pointsFromFile: total > 0,
        answer, answerSource, solution: solution.length ? blocksHtml(solution) : undefined,
        flags: [...flags], reviewed: false, ...(en && { en }), ...(kind === 'open' && type === 'short' && { open: true }),
      };
      if (en && !q.answer && solution.length && type !== 'essay') {
        const v = normalizeEnglish(q, textOf(solution[0].runs).replace(/^\s*(?:Answer|Key|Đáp án)\s*[:.]?/i, ''));
        if (v) { q.answer = v; q.answerSource = 'file'; }
      }
      if (type === 'essay' && solution.length) { q.answer = mathText(q.solution!); q.answerSource = 'file'; }
      if (pending) {
        q.context = blocksHtml(blocks.slice(pending.from, pending.to));
        ranges.context.set(id, pending);
      }
      pending = ctx;
      ranges.question.set(id, { from: st.i, to: qEnd });
      questions.push(q);
    });

    /* Bài viết không đánh số vẫn là một câu để có chỗ làm và chấm. */
    if (kind === 'essay' && !starts.length) {
      const from = Math.min(sec.to, sec.introFrom + sec.titleBlocks.length), pts = pointsIn(titleText).slice(0, 1);
      const id = `${sid}q1`;
      questions.push({
        id, num: ++globalLast, label: 'Bài viết', type: 'essay', stem: blocksHtml(introBlocks), options: [], display: 'text',
        points: pts[0] ?? 0, pointsFromFile: pts.length > 0, answer: '', flags: introBlocks.some(b => BLANK.test(textOf(b.runs))) ? ['Câu này còn chỗ chưa điền trong file mẫu'] : [], reviewed: false, en: true,
      });
      ranges.question.set(id, { from, to: sec.to });
      ranges.intro.delete(sid);
      introBlocks.length = 0;
    }

    /* Kiểm tra chéo trong phần. */
    const counts = questions.filter(q => q.type === 'mcq').map(q => q.options.length);
    const mode = counts.sort((a, b) => counts.filter(c => c === b).length - counts.filter(c => c === a).length)[0];
    questions.forEach((q, k) => {
      if (q.type === 'mcq' && q.options.length !== mode) q.flags.push(`Chỉ thấy ${q.options.length} phương án, các câu khác có ${mode}`);
      if (q.type === 'tf' && q.options.length !== 4) q.flags.push(`Thấy ${q.options.length} ý, câu đúng/sai thường có 4`);
      const prev = questions[k - 1];
      if (prev && q.num !== prev.num + 1) q.flags.push(`Số câu nhảy từ ${prev.num} sang ${q.num}, có thể sót câu`);
    });

    /* Điểm: chỉ lấy từ đề. Không có thì để mức tạm và báo rõ. */
    const all = titleText + '\n' + introText;
    const each = /mỗi\s+(?:câu|ý đúng|câu (?:trả lời )?đúng)[^.\d\n]{0,50}(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)(?!\p{L})/iu.exec(all);
    const eachEn = en ? /(\d+(?:[.,]\d+)?)\s*(?:points?|pts?|marks?)\s*(?:each|per|for each)|each[^.\d\n]{0,40}?(\d+(?:[.,]\d+)?)\s*(?:points?|pts?|marks?)/i.exec(all) : null;
    const totals = pointsIn(all);
    const loose = /(\d+(?:[.,]\d+)?)\s*điểm/iu.exec(titleText);
    const missing = questions.filter(q => !q.pointsFromFile);
    if (missing.length) {
      const total = totals[0] ?? (each ? undefined : loose ? num(loose[1]) : undefined);
      const known = questions.reduce((n, q) => n + q.points, 0);
      const p = eachEn ? num(eachEn[1] ?? eachEn[2]) : each ? num(each[1]) : total !== undefined && total > known ? (total - known) / missing.length : null;
      for (const q of missing) {
        q.points = p ?? defaultPoints(q.type, headerText);
        q.pointsFromFile = p !== null;
      }
    }

    out.push({
      id: sid, title: sec.titleBlocks.reduce((h, b) => h + (h ? (b.brk ? '<br>' : ' ') : '') + toHtml(trimRuns(b.runs)), ''),
      intro: blocksHtml(introBlocks), type: secType, questions, tfScale: tfScaleFrom(all) ?? [...DEFAULT_TF], ...(listening && { listening }),
    });
  });

  /* "PART C (3.0 points)" gồm nhiều mục: điểm chia cho mọi câu trong PART chưa có điểm riêng. */
  if (en) {
    let from = -1, total = 0;
    const share = (to: number) => {
      const group = out.slice(from, to);
      if (from < 0 || !total || group.length < 2) return;
      const own = (k: number) => {
        const t = sections[k].titleBlocks.filter(b => !isPartHead(textOf(b.runs))).map(b => textOf(b.runs)).join(' ');
        return pointsIn(t).length > 0 || /\d\s*(?:points?|pts?|marks?)\s*(?:each|per)|điểm\s*\/\s*câu|mỗi câu/i.test(t);
      };
      const known = group.filter((_, k) => own(from + k)).flatMap(s => s.questions).reduce((n, q) => n + q.points, 0);
      const rest = group.filter((_, k) => !own(from + k)).flatMap(s => s.questions).filter(q => !pointsIn(plain(q.stem)).length);
      if (rest.length && total > known) for (const q of rest) { q.points = Math.round((total - known) / rest.length * 1e4) / 1e4; q.pointsFromFile = true; }
    };
    sections.forEach((s, k) => {
      const part = s.titleBlocks.map(b => textOf(b.runs)).find(isPartHead);
      if (!part) return;
      share(k);
      from = k; total = pointsIn(part)[0] ?? 0;
    });
    share(out.length);
  }

  // Phần có tiêu đề nhưng chưa ra câu nào vẫn giữ lại để người soát thấy.
  /* Đề mẫu 2025: PHẦN III không ghi dạng, chỉ ghi "Thí sinh trả lời từ câu…". */
  const count = out.reduce((n, s) => n + s.questions.length, 0);
  if (!count) warnings.push('Không nhận ra câu hỏi nào. Hãy thêm câu bằng tay hoặc thử file rõ hơn.');
  for (const s of out) {
    if (!s.type && s.questions.length) {
      const types = new Set(s.questions.map(q => q.type));
      if (types.size === 1) s.type = s.questions[0].type;
      for (const q of s.questions) if (q.type === 'short') q.flags.push('Đề không ghi dạng câu, web tạm xếp là trả lời ngắn');
    }
    if (!s.questions.length) warnings.push(`Phần “${plain(s.title)}” chưa tách được câu nào.`);
  }

  if (BLANK.test(headerText)) warnings.push('Đầu đề còn chỗ trong ngoặc vuông [ ] chưa điền.');
  let script: string | undefined;
  if (tail !== null) {
    let key = blocks.slice(tail);
    const at = en ? key.findIndex(b => !b.table && textOf(b.runs).trim().length < 90 && SCRIPT_HEAD.test(textOf(b.runs))) : -1;
    if (at >= 0) {
      const stop = key.findIndex((b, i) => i > at && (END.test(textOf(b.runs)) || (keyHead(textOf(b.runs)) && !SCRIPT_HEAD.test(textOf(b.runs)))));
      const to = stop < 0 ? key.length : stop;
      script = key.slice(at + 1, to).reduce((s, b) => s + (b.brk || !s ? '\n' : ' ') + textOf(b.runs).trim(), '').replace(/\n{2,}/g, '\n').trim() || undefined;
      if (script && BLANK.test(script)) script = undefined;
      key = [...key.slice(0, at), ...key.slice(to)];
    }
    if (!other) applyKey(key, out);
  }

  if (opt.key) applyKey(opt.key, out);

  // Đầu đề Word hay nằm trong bảng hai cột.
  const heads = blocks.slice(0, headerTo).map((b, i) => (b.table ? b.table.flat().join('\n').replace(/\s+(?=(?:Môn|Thời gian|Mã đề|MÃ ĐỀ|Năm học|NĂM HỌC|Ngày|\(Đề)(?!\p{L}))/gu, '\n') : texts[i]));
  const minutes = /(?:thời\s*gian|time)[^\d\n]{0,40}(\d{1,3})\s*(?:phút|minutes|mins?|')/iu.exec((heads.length ? heads : texts.slice(0, 1)).join(' ') || '')
    ?? /thời\s*gian[^\d\n]{0,40}(\d{1,3})\s*phút/iu.exec(texts.slice(0, 40).join(' '));
  const titleLine = heads.join('\n').split(/[\n\t]/)
    .map(t => t.trim()).find(t => /^(?:ENGLISH (?:TEST|EXAM)|ĐỀ|KỲ THI|KÌ THI|KIỂM TRA|BÀI KIỂM TRA|BÀI THI)/.test(t) && t.length < 140);

  return {
    title: titleLine ?? opt.fileName.replace(/\.[^.]+$/, ''),
    header: blocksHtml(blocks.slice(0, headerTo)),
    footer: end < blocks.length && tail !== end ? blocksHtml(blocks.slice(end, footerTo)) : '',
    minutes: minutes ? Number(minutes[1]) : null,
    sections: out, warnings, leak, tail: end < blocks.length ? (tail ?? null) : null, script, ranges,
  };
}

/** "Đáp án: C" ghi ngay sau câu là lời giải kèm, không phải tiêu đề bảng đáp án. */
const SOLUTION_VALUE = /(?:án|số)\s*(?:đúng\s*)?(?:là\s*)?[:.]\s*\S{1,12}\s*$/iu;

function nextNumber(texts: string[], from: number, numeric: boolean): number | null {
  for (let i = from; i < texts.length; i++) {
    const m = Q_WORD.exec(texts[i]) ?? (numeric ? Q_NUM.exec(texts[i]) : null);
    if (m) return Number(m[1]);
  }
  return null;
}

function defaultPoints(t: QType, header: string): number {
  if (t === 'mcq') return 0.25;
  if (t === 'short') return /to[áa]n/i.test(header) ? 0.5 : 0.25;
  return 1;
}

/** "đúng 1 ý được 0,1 điểm; 2 ý được 0,25 điểm…" */
export function tfScaleFrom(t: string): number[] | null {
  const m = [...t.matchAll(/(?:đúng|chính xác)[^\d\n]{0,25}0?([1-4])\s*ý[^\d\n]{0,40}(\d+(?:[.,]\d+)?)\s*điểm/giu)];
  if (m.length !== 4) return null;
  const v = [0, 0, 0, 0];
  for (const x of m) v[Number(x[1]) - 1] = num(x[2]);
  return v[3] > 0 && v.every(x => x > 0) ? v.map(x => x / v[3]) : null;
}
