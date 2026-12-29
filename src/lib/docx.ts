import JSZip from 'jszip';
import { ATOM, type Block, type Run, esc, textOf, toHtml, trimRuns } from './rich.ts';
import { ommlToMathml } from './omml.ts';
import { END, SUB, SUP, eqToMathml } from './eqField.ts';

const kids = (e: Element | null | undefined) => (e ? [...e.children] : []);
const kid = (e: Element | null | undefined, n: string) => kids(e).find(c => c.localName === n);
const attr = (e: Element | null | undefined, n: string) => (e ? [...e.attributes].find(a => a.localName === n)?.value : undefined);
const val = (e: Element | null | undefined) => attr(e, 'val');
const deep = (e: Element, n: string) => [...e.getElementsByTagName('*')].filter(c => c.localName === n);
const on = (e: Element | undefined) => !!e && !/^(0|false|none|off)$/.test(val(e) ?? '1');

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };
export const MATHTYPE_FLAG = 'Có công thức MathType hoặc hình WMF, cần so với đề gốc';
const LOST_FLAG = 'Có hình hoặc công thức web không vẽ được. Hãy mở file bằng Word, lưu thành PDF rồi tải bản PDF lên';

/** Ký tự hay gặp trong phông Symbol. */
const SYMBOL: Record<string, string> = {
  a: 'α', b: 'β', c: 'χ', d: 'δ', e: 'ε', f: 'φ', g: 'γ', h: 'η', i: 'ι', j: 'ϕ', k: 'κ', l: 'λ', m: 'μ', n: 'ν', o: 'ο', p: 'π', q: 'θ', r: 'ρ', s: 'σ', t: 'τ', u: 'υ', v: 'ϖ', w: 'ω', x: 'ξ', y: 'ψ', z: 'ζ',
  A: 'Α', B: 'Β', C: 'Χ', D: 'Δ', E: 'Ε', F: 'Φ', G: 'Γ', H: 'Η', I: 'Ι', J: 'ϑ', K: 'Κ', L: 'Λ', M: 'Μ', N: 'Ν', O: 'Ο', P: 'Π', Q: 'Θ', R: 'Ρ', S: 'Σ', T: 'Τ', U: 'Υ', V: 'ς', W: 'Ω', X: 'Ξ', Y: 'Ψ', Z: 'Ζ',
  '"': '∀', $: '∃', "'": '∋', '*': '∗', '-': '−', '@': '≅', '\\': '∴', '^': '⊥', '~': '∼',
  '\xA1': 'ϒ', '\xA2': '′', '\xA3': '≤', '\xA4': '⁄', '\xA5': '∞', '\xA6': 'ƒ', '\xAB': '↔', '\xAC': '←', '\xAD': '↑', '\xAE': '→', '\xAF': '↓',
  '\xB0': '°', '\xB1': '±', '\xB2': '″', '\xB3': '≥', '\xB4': '×', '\xB5': '∝', '\xB6': '∂', '\xB7': '·', '\xB8': '÷', '\xB9': '≠', '\xBA': '≡', '\xBB': '≈', '\xBC': '…',
  '\xC0': 'ℵ', '\xC1': 'ℑ', '\xC2': 'ℜ', '\xC3': '℘', '\xC4': '⊗', '\xC5': '⊕', '\xC6': '∅', '\xC7': '∩', '\xC8': '∪', '\xC9': '⊃', '\xCA': '⊇', '\xCB': '⊄', '\xCC': '⊂', '\xCD': '⊆', '\xCE': '∈', '\xCF': '∉',
  '\xD0': '∠', '\xD1': '∇', '\xD5': '∏', '\xD6': '√', '\xD7': '⋅', '\xD8': '¬', '\xD9': '∧', '\xDA': '∨', '\xDB': '⇔', '\xDC': '⇐', '\xDD': '⇑', '\xDE': '⇒', '\xDF': '⇓', '\xE5': '∑', '\xF2': '∫',
};

interface Ctx {
  rels: Map<string, string>;
  media: Map<string, string>;
  converted: Set<string>;
  num: ReturnType<typeof numbering>;
  /** Các trường Word đang mở (lồng nhau được): mã trường, và đã sang phần kết quả chưa. */
  fields: { code: string; result: boolean }[];
  styles: Map<string, { numPr?: Element; base?: string; rPr?: Element }>;
}

export async function parseDocx(file: Blob, converted: Set<string> = new Set()): Promise<Block[]> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = async (p: string) => {
    const f = zip.file(p);
    return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null;
  };
  const doc = await xml('word/document.xml');
  if (!doc) throw new Error('File Word không có nội dung. Hãy mở bằng Word và lưu lại dạng .docx.');
  const rels = new Map<string, string>();
  for (const r of kids((await xml('word/_rels/document.xml.rels'))?.documentElement)) {
    const t = attr(r, 'Target') ?? '';
    rels.set(attr(r, 'Id') ?? '', t.startsWith('/') ? t.slice(1) : 'word/' + t);
  }
  const media = new Map<string, string>();
  for (const p of new Set(rels.values())) {
    const f = zip.file(p);
    const mime = converted.has(p) ? 'image/png' : MIME[p.split('.').pop()!.toLowerCase()];
    if (f && mime) media.set(p, `data:${mime};base64,${await f.async('base64')}`);
  }
  const styles: Ctx['styles'] = new Map();
  for (const s of kids((await xml('word/styles.xml'))?.documentElement)) if (s.localName === 'style')
    styles.set(attr(s, 'styleId') ?? '', { numPr: kid(kid(s, 'pPr'), 'numPr'), base: val(kid(s, 'basedOn')), rPr: kid(s, 'rPr') });
  const ctx: Ctx = { rels, media, converted, styles, fields: [], num: numbering(await xml('word/numbering.xml')) };
  const body = kid(doc.documentElement, 'body');
  return kids(body).flatMap((e, at) => blockOf(e, ctx).map(b => ({ ...b, at })));
}

/** Bản sao file Word chỉ giữ các phần tử từ from tới trước to, để đề gốc của mỗi đề không lẫn đề khác hay đáp án. */
export async function cutDocx(file: Blob, from: number, to: number): Promise<Blob> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const doc = new DOMParser().parseFromString(await zip.file('word/document.xml')!.async('string'), 'application/xml');
  kids(kid(doc.documentElement, 'body')).forEach((e, i) => { if ((i < from || i >= to) && e.localName !== 'sectPr') e.remove(); });
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

function blockOf(e: Element, ctx: Ctx): Block[] {
  if (e.localName === 'p') return paragraph(e, ctx);
  if (e.localName === 'tbl') return table(e, ctx);
  if (['sdt', 'sdtContent', 'customXml', 'ins', 'moveTo'].includes(e.localName)) return kids(e).flatMap(c => blockOf(c, ctx));
  return [];
}

function numbering(doc: Document | null) {
  const abs = new Map<string, Element>(), nums = new Map<string, { abs: string; over: Element[] }>();
  for (const e of kids(doc?.documentElement)) {
    if (e.localName === 'abstractNum') abs.set(attr(e, 'abstractNumId') ?? '', e);
    if (e.localName === 'num') nums.set(attr(e, 'numId') ?? '', { abs: val(kid(e, 'abstractNumId')) ?? '', over: kids(e).filter(c => c.localName === 'lvlOverride') });
  }
  const counters = new Map<string, number[]>(), started = new Set<string>();
  return (numId: string, ilvl: number): string => {
    const n = nums.get(numId), a = n && abs.get(n.abs);
    if (!n || !a) return '';
    const lvl = (i: number) => kid(n.over.find(o => attr(o, 'ilvl') === String(i)), 'lvl') ?? kids(a).find(c => c.localName === 'lvl' && attr(c, 'ilvl') === String(i));
    const start = (i: number) => Number(val(kid(n.over.find(o => attr(o, 'ilvl') === String(i)), 'startOverride')) ?? val(kid(lvl(i), 'start')) ?? 1);
    const c = counters.get(n.abs) ?? [];
    counters.set(n.abs, c);
    if (!started.has(numId)) {
      started.add(numId);
      if (n.over.some(o => kid(o, 'startOverride'))) c.length = 0;
    }
    c[ilvl] = c[ilvl] === undefined ? start(ilvl) : c[ilvl] + 1;
    c.length = ilvl + 1;
    const text = val(kid(lvl(ilvl), 'lvlText')) ?? '';
    if (val(kid(lvl(ilvl), 'numFmt')) === 'bullet') return '•';
    return text.replace(/%(\d)/g, (_, d) => format(c[d - 1] ?? start(d - 1), val(kid(lvl(d - 1), 'numFmt')) ?? 'decimal'));
  };
}

export function format(n: number, fmt: string): string {
  if (/Letter$/.test(fmt)) {
    const s = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26));
    return fmt === 'upperLetter' ? s.toUpperCase() : s;
  }
  if (/Roman$/.test(fmt)) {
    let s = '';
    for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as const)
      while (n >= v) { s += r; n -= v; }
    return fmt === 'upperRoman' ? s.toUpperCase() : s;
  }
  return fmt === 'decimalZero' ? String(n).padStart(2, '0') : String(n);
}

function style(rPr: Element | undefined, base: Partial<Run> = {}): Partial<Run> {
  if (!rPr) return base;
  const s: Partial<Run> = { ...base };
  const b = kid(rPr, 'b'), i = kid(rPr, 'i'), u = kid(rPr, 'u'), v = val(kid(rPr, 'vertAlign'));
  if (b) s.b = on(b) || undefined;
  if (i) s.i = on(i) || undefined;
  if (u) s.u = (val(u) ?? 'single') !== 'none' || undefined;
  if (v) { s.sup = v === 'superscript' || undefined; s.sub = v === 'subscript' || undefined; }
  const c = val(kid(rPr, 'color'));
  if (c) s.color = /^[0-9a-f]{6}$/i.test(c) && !dark(c) ? '#' + c.toLowerCase() : undefined;
  const hl = val(kid(rPr, 'highlight')), sh = attr(kid(rPr, 'shd'), 'fill');
  if ((hl && !/^(none|white)$/.test(hl)) || (sh && !/^(auto|ffffff)$/i.test(sh))) s.hl = true;
  return s;
}

/** Gần đen thì coi như chữ thường. */
const dark = (c: string) => [0, 2, 4].every(i => parseInt(c.slice(i, i + 2), 16) < 0x40);

function paragraph(p: Element, ctx: Ctx): Block[] {
  const pPr = kid(p, 'pPr');
  const flags = new Set<string>();
  const extra: Block[] = [];
  let st = ctx.styles.get(val(kid(pPr, 'pStyle')) ?? '');
  let numPr = kid(pPr, 'numPr');
  let base: Partial<Run> = {};
  for (let hop = 0; st && hop < 6; hop++) {
    numPr ??= st.numPr;
    base = { ...style(st.rPr), ...base };
    st = ctx.styles.get(st.base ?? '');
  }
  const runs: Run[] = [];
  const numId = val(kid(numPr, 'numId'));
  if (numPr && numId && numId !== '0') {
    const label = ctx.num(numId, Number(val(kid(numPr, 'ilvl')) ?? 0));
    if (label) runs.push({ ...style(kid(pPr, 'rPr'), base), t: label + ' ' });
  }
  inline(p, ctx, base, runs, flags, extra);
  const block: Block = { runs: merge(runs), brk: true };
  // Xuống dòng mềm (Shift+Enter) trong Word: mỗi dòng là một dòng riêng để nhận ra câu và phương án.
  const lines = splitLines(block.runs);
  const f = [...flags];
  return [...lines.map((r, i) => ({ runs: r, brk: true, flags: i === 0 ? f : undefined })).filter(b => textOf(b.runs).trim() || b.flags?.length), ...extra];
}

function splitLines(runs: Run[]): Run[][] {
  const out: Run[][] = [[]];
  for (const r of runs) {
    if (r.html !== undefined) { out[out.length - 1].push(r); continue; }
    r.t.split('\n').forEach((t, i) => {
      if (i) out.push([]);
      if (t) out[out.length - 1].push({ ...r, t });
    });
  }
  return out;
}

function merge(runs: Run[]): Run[] {
  const out: Run[] = [];
  const sig = (r: Run) => [r.b, r.i, r.u, r.sup, r.sub, r.color, r.hl].join();
  for (const r of runs) {
    const l = out[out.length - 1];
    if (l && l.html === undefined && r.html === undefined && sig(l) === sig(r)) l.t += r.t;
    else out.push({ ...r });
  }
  for (const r of out) if (r.html === undefined) r.t = r.t.normalize('NFC').replace(/\u00A0/g, ' ');
  return out;
}

function inline(p: Element, ctx: Ctx, base: Partial<Run>, out: Run[], flags: Set<string>, extra: Block[]) {
  for (const e of kids(p)) {
    switch (e.localName) {
      case 'r': run(e, ctx, base, out, flags, extra); break;
      case 'oMath': out.push({ t: ATOM, html: ommlToMathml(e) }); break;
      case 'oMathPara': for (const m of kids(e)) if (m.localName === 'oMath') out.push({ t: ATOM, html: ommlToMathml(m) }); break;
      case 'hyperlink': case 'ins': case 'smartTag': case 'sdt': case 'sdtContent': case 'fldSimple': case 'moveTo': case 'dir': case 'bdo':
        inline(e, ctx, base, out, flags, extra); break;
    }
  }
}

function run(r: Element, ctx: Ctx, base: Partial<Run>, out: Run[], flags: Set<string>, extra: Block[]) {
  const rPr = kid(r, 'rPr');
  if (on(kid(rPr, 'vanish'))) return;
  const cs = ctx.styles.get(val(kid(rPr, 'rStyle')) ?? '');
  const s = style(rPr, cs ? style(cs.rPr, base) : base);
  const symbol = /^Symbol$/i.test(attr(kid(rPr, 'rFonts'), 'ascii') ?? '');
  for (const e of kids(r)) {
    const field = ctx.fields[ctx.fields.length - 1];
    const eq = !!field && /^\s*EQ\b/i.test(field.code);
    if (eq && field.result && e.localName === 't') continue;
    if (field && !field.result && (e.localName === 'instrText' || e.localName === 'sym')) {
      const t = e.localName === 'sym' ? sym(String.fromCharCode(parseInt(attr(e, 'char') ?? '0', 16)), flags) : symbol ? sym(e.textContent ?? '', flags) : e.textContent ?? '';
      field.code += s.sup || s.sub ? (s.sup ? SUP : SUB) + t + END : t;
      continue;
    }
    switch (e.localName) {
      case 'fldChar': {
        const k = attr(e, 'fldCharType');
        if (k === 'begin') ctx.fields.push({ code: '', result: false });
        else if (k === 'separate' && field) field.result = true;
        else if (k === 'end' && ctx.fields.pop() && eq) {
          const html = eqToMathml(field.code), outer = ctx.fields[ctx.fields.length - 1];
          if (outer && !outer.result) outer.code += field.code.replace(/^\s*EQ\s*/i, '');
          else { out.push({ t: ATOM, html }); flags.add('Có công thức kiểu cũ (trường EQ), cần so với đề gốc'); }
        }
        break;
      }
      case 't': {
        const t = e.textContent ?? '';
        out.push({ ...s, t: symbol ? sym(t, flags) : t });
        break;
      }
      case 'tab': out.push({ ...s, t: '\t' }); break;
      case 'br': if (attr(e, 'type') !== 'page') out.push({ ...s, t: '\n' }); break;
      case 'cr': out.push({ ...s, t: '\n' }); break;
      case 'noBreakHyphen': out.push({ ...s, t: '-' }); break;
      case 'sym': {
        const c = String.fromCharCode(parseInt(attr(e, 'char') ?? '0', 16));
        if (/^Symbol$/i.test(attr(e, 'font') ?? '')) out.push({ ...s, t: sym(c, flags) });
        else { out.push({ ...s, t: '▪' }); flags.add('Có ký hiệu đặc biệt, cần so với đề gốc'); }
        break;
      }
      case 'drawing': case 'pict': case 'object': graphic(e, ctx, out, flags, extra); break;
      case 'AlternateContent': graphic(kid(e, 'Choice') ?? e, ctx, out, flags, extra); break;
    }
  }
}

function sym(t: string, flags: Set<string>): string {
  return [...t].map(ch => {
    const c = ch >= '\uF000' && ch <= '\uF0FF' ? String.fromCharCode(ch.charCodeAt(0) - 0xf000) : ch;
    if (SYMBOL[c]) return SYMBOL[c];
    if (/[\s\d+=()[\]{}.,;:/<>|!%&#?_]/.test(c)) return c;
    flags.add('Có ký hiệu đặc biệt, cần so với đề gốc');
    return c;
  }).join('');
}

function graphic(e: Element, ctx: Ctx, out: Run[], flags: Set<string>, extra: Block[]) {
  // Chữ trong khung (text box) vẫn là nội dung đề.
  const box = deep(e, 'txbxContent')[0];
  if (box) {
    extra.push(...kids(box).flatMap(c => blockOf(c, ctx)));
    flags.add('Có khung chữ hoặc hình vẽ trong Word, cần so với đề gốc');
  }
  const ole = deep(e, 'OLEObject').length > 0;
  const refs = [...deep(e, 'blip').map(b => attr(b, 'embed')), ...deep(e, 'imagedata').map(b => attr(b, 'id'))].filter(Boolean) as string[];
  const ext = deep(e, 'extent')[0];
  const shape = deep(e, 'shape')[0]?.getAttribute('style') ?? '';
  const pt = /(?:^|;)\s*width:\s*([\d.]+)pt/.exec(shape);
  const w = ext ? Number(attr(ext, 'cx')) / 9525 : pt ? Number(pt[1]) * 4 / 3 : 0;
  for (const id of new Set(refs)) {
    const path = ctx.rels.get(id) ?? '';
    const src = ctx.media.get(path);
    if (!src) {
      out.push({ t: ATOM, html: `<span class="lost">[thiếu ${ole ? 'công thức' : 'hình'}]</span>` });
      flags.add(LOST_FLAG);
      continue;
    }
    if (ole || ctx.converted.has(path)) flags.add(MATHTYPE_FLAG);
    const crop = refs.length === 1 && deep(e, 'srcRect')[0];
    if (crop && [...crop.attributes].some(a => Number(a.value) > 0)) flags.add('Hình đã bị cắt trong Word, web hiển thị cả hình');
    out.push({ t: ATOM, html: `<img src="${esc(src)}" alt="Hình trong đề"${w ? ` style="width:${Math.round(w)}px"` : ''}>` });
  }
  if (!refs.length && !box) {
    out.push({ t: ATOM, html: '<span class="lost">[thiếu hình vẽ]</span>' });
    flags.add(LOST_FLAG);
  }
}

function table(t: Element, ctx: Ctx): Block[] {
  const flags = new Set<string>();
  const rows = kids(t).filter(r => r.localName === 'tr').map(r => kids(r).flatMap(c => (c.localName === 'sdt' ? kids(kid(c, 'sdtContent')) : [c])).filter(c => c.localName === 'tc').map(c => {
    const blocks = kids(c).flatMap(x => blockOf(x, ctx));
    const pr = kid(c, 'tcPr');
    const vm = kid(pr, 'vMerge');
    return { blocks, span: Number(val(kid(pr, 'gridSpan')) ?? 1), cont: !!vm && val(vm) !== 'restart', start: !!vm && val(vm) === 'restart' };
  }));
  const texts = rows.map(r => r.map(c => c.blocks.map(b => textOf(b.runs)).join(' ').trim()));
  const flat = texts.flat();
  // Bảng chỉ dùng để dàn trang (các phương án hay cả câu nằm trong ô): trả về từng dòng.
  const opts = flat.filter(x => /^\s*[A-Da-d]\s*[.)]/.test(x)).length;
  const qs = flat.filter(x => /^\s*(?:Câu|Question)\s*\d+\s*[.:]\s*\S{2,}/i.test(x)).length;
  const isKey = flat.filter(x => /^(?:\d{1,3}\s*[.\-:)]?\s*[A-D]?|[A-D]|Đ|S|Đúng|Sai)$/i.test(x)).length > flat.length / 2;
  if (!isKey && (opts >= 2 || qs >= 1)) return rows.flat().filter(c => !c.cont).flatMap(c => c.blocks);

  for (const c of rows.flat()) for (const b of c.blocks) for (const f of b.flags ?? []) flags.add(f);
  let html = '<table>';
  rows.forEach((r, ri) => {
    html += '<tr>';
    let col = 0;
    for (const c of r) {
      if (!c.cont) {
        let rs = 1;
        if (c.start) for (let k = ri + 1; k < rows.length; k++) {
          let cc = 0;
          const below = rows[k].find(x => { const hit = cc === col; cc += x.span; return hit; });
          if (!below?.cont) break;
          rs++;
        }
        html += `<td${c.span > 1 ? ` colspan="${c.span}"` : ''}${rs > 1 ? ` rowspan="${rs}"` : ''}>${c.blocks.map(b => (b.table ? toHtml(b.runs) : `<p>${toHtml(trimRuns(b.runs))}</p>`)).join('')}</td>`;
      }
      col += c.span;
    }
    html += '</tr>';
  });
  html += '</table>';
  return [{ runs: [{ t: ATOM, html }], brk: true, table: texts, flags: [...flags] }];
}
