/** Dòng chữ có định dạng. Hình, công thức, bảng là một "nguyên tử" chiếm đúng 1 ký tự
 *  nên mọi phép cắt theo vị trí chữ đều giữ được chúng. */
export interface Run {
  t: string;
  b?: boolean; i?: boolean; u?: boolean; sup?: boolean; sub?: boolean;
  color?: string; hl?: boolean;
  html?: string;
}

export const ATOM = '\uFFFC';

export interface Block {
  runs: Run[];
  /** Bắt đầu một đoạn mới (PDF: dòng bị ngắt tự động thì là false). */
  brk: boolean;
  table?: string[][];
  flags?: string[];
  pos?: { page: number; left?: number; top: number; bottom: number };
  /** PDF: các cụm chữ cách xa nhau trong dòng, x là tâm cụm. Dùng để dò cột của bảng đáp án. */
  cells?: { t: string; x: number }[];
  /** Chữ máy đọc của dòng này không đủ tin để hiển thị thay đề gốc. */
  complex?: boolean;
  /** Word: nằm trong phần tử thứ mấy của thân văn bản, để cắt file khi có nhiều đề. */
  at?: number;
}

export const textOf = (runs: Run[]) => runs.map(r => r.t).join('');

export function slice(runs: Run[], from: number, to = Infinity): Run[] {
  const out: Run[] = [];
  let p = 0;
  for (const r of runs) {
    const a = Math.max(from - p, 0), b = Math.min(to - p, r.t.length);
    if (a < b) out.push(a === 0 && b === r.t.length ? r : { ...r, t: r.t.slice(a, b) });
    p += r.t.length;
  }
  return out;
}

export function trimRuns(runs: Run[]): Run[] {
  const t = textOf(runs);
  const a = t.length - t.trimStart().length;
  return slice(runs, a, Math.max(a, t.trimEnd().length));
}

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function toHtml(runs: Run[]): string {
  return runs.map(r => {
    if (r.html !== undefined) return r.html;
    let h = esc(r.t).replace(/\n/g, '<br>').replace(/\t/g, '&emsp;');
    if (r.sup) h = `<sup>${h}</sup>`;
    if (r.sub) h = `<sub>${h}</sub>`;
    if (r.u) h = `<u>${h}</u>`;
    if (r.i) h = `<i>${h}</i>`;
    if (r.b) h = `<b>${h}</b>`;
    if (r.hl) h = `<mark>${h}</mark>`;
    if (r.color && /^#[0-9a-f]{6}$/i.test(r.color)) h = `<span style="color:${r.color}">${h}</span>`;
    return h;
  }).join('');
}

export function plain(html: string): string {
  return html
    .replace(/<img[^>]*>/g, ' [hình] ')
    .replace(/<\/(p|td|th|tr|li)>|<br>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&emsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}

export function blocksHtml(bs: Block[]): string {
  let out = '', open = false;
  for (const b of bs) {
    const h = toHtml(trimRuns(b.runs));
    if (!h) continue;
    if (b.table) { out += (open ? '</p>' : '') + h; open = false; continue; }
    if (b.brk || !open) out += (open ? '</p>' : '') + '<p>' + h;
    else out += ' ' + h;
    open = true;
  }
  return out + (open ? '</p>' : '');
}

/** Như plain nhưng giữ được cấu trúc phân số, luỹ thừa… để người hoặc AI đọc không nhầm. */
export function mathText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const go = (n: Node): string => {
    if (n.nodeType === 3) return n.textContent ?? '';
    if (n.nodeType !== 1) return '';
    const e = n as Element, c = [...e.childNodes].map(go), all = c.join('');
    const g = (x = '') => (/^[\p{L}\d]$|^\d+$/u.test(x) ? x : `(${x})`);
    switch (e.localName) {
      case 'mfrac': return `${g(c[0])}/${g(c[1])}`;
      case 'msup': case 'mover': return `${c[0]}^${g(c[1])}`;
      case 'msub': case 'munder': return `${c[0]}_${g(c[1])}`;
      case 'msubsup': case 'munderover': return `${c[0]}_${g(c[1])}^${g(c[2])} `;
      case 'msqrt': return `√${g(all)}`;
      case 'mroot': return `căn bậc ${c[1]} của ${g(c[0])}`;
      case 'mtr': return all + '; ';
      case 'mtd': case 'td': case 'th': return all + ' | ';
      case 'sup': return `^${g(all)}`;
      case 'sub': return `_${g(all)}`;
      case 'img': return ' [hình] ';
      case 'p': case 'tr': case 'br': return all + '\n';
      default: return all;
    }
  };
  return go(doc.body).replace(/[ \t]+/g, ' ').replace(/\n\s*/g, '\n').trim();
}
