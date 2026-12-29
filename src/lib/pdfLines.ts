/** Ghép các mẩu chữ rời của PDF hoặc OCR thành dòng. Tách riêng khỏi pdf.js để kiểm thử được. */
import type { Block, Run } from './rich.ts';

/** Toạ độ theo tỉ lệ trang, gốc trên trái. base là đường chân chữ, h là cỡ chữ. */
export interface Item { t: string; x: number; w: number; base: number; h: number; font?: string; conf?: number }

const LEGACY = /(?:^|\+)\.?(?:Vn[A-Z]|VNI)/;
const MATHFONT = /Math|Symbol|MT-?Extra|Euclid|CMMI|CMSY|CMEX|Fences/i;
const ODD = /[\uE000-\uF8FF\uFFFD\u{1D400}-\u{1D7FF}√∫∑∏]/u;

export function buildLines(items: Item[], page: number): Block[] {
  const its = items.filter(i => i.t.trim()).sort((a, b) => a.base - b.base);
  if (!its.length) return [];
  const hs = its.flatMap(i => Array<number>(Math.min(40, i.t.length)).fill(i.h)).sort((a, b) => a - b);
  const em = hs[hs.length >> 1];

  // Các đường chân chữ cách nhau dưới 0,75 cỡ chữ là tử, mẫu, mũ, chỉ số của cùng một dòng.
  const lines: Item[][] = [];
  let prev = -1;
  for (const i of its) {
    if (lines.length && i.base - prev < em * 0.75) lines[lines.length - 1].push(i);
    else lines.push([i]);
    prev = i.base;
  }
  const rights = lines.map(l => Math.max(...l.map(i => i.x + i.w)));
  const lefts = lines.map(l => Math.min(...l.map(i => i.x)));
  const R = Math.max(...rights), L = Math.min(...lefts), W = R - L || 1;

  return lines.map((l, k) => {
    // Đường chân chính là đường có nhiều chữ cỡ thường nhất.
    const votes = new Map<number, number>();
    for (const i of l) if (i.h > em * 0.8) {
      const key = Math.round(i.base / (em * 0.15));
      votes.set(key, (votes.get(key) ?? 0) + i.w);
    }
    const best = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
    const main = best === undefined ? l[0].base : best * em * 0.15;
    l.sort((a, b) => a.x - b.x);
    let complex = false;
    const runs: Run[] = [];
    let end = -1;
    const cells: { t: string; a: number; b: number }[] = [];
    for (const i of l) {
      const off = i.base - main;
      const small = i.h < em * 0.8;
      if (Math.abs(off) > em * 0.2 || small || ODD.test(i.t) || LEGACY.test(i.font ?? '') || MATHFONT.test(i.font ?? '')) complex = true;
      const gap = i.x - end;
      const cell = cells[cells.length - 1];
      if (cell && gap < em * 0.8) { cell.t += (gap > em * 0.18 ? ' ' : '') + i.t; cell.b = i.x + i.w; }
      else cells.push({ t: i.t, a: i.x, b: i.x + i.w });
      if (end >= 0 && gap > em * 0.18 && !/\s$/.test(runs[runs.length - 1]?.t ?? '') && !/^\s/.test(i.t))
        runs.push({ t: gap > em * 1.6 ? '\t' : ' ' });
      runs.push({
        t: i.t.normalize(ODD.test(i.t) ? 'NFKC' : 'NFC'),
        b: /bold|black|semibd/i.test(i.font ?? '') || undefined,
        i: /ital|obli/i.test(i.font ?? '') || undefined,
        sup: (small && off < -em * 0.12) || undefined,
        sub: (small && off > em * 0.08) || undefined,
      });
      end = i.x + i.w;
    }
    const conf = Math.min(100, ...l.map(i => i.conf ?? 100));
    return {
      runs,
      cells: cells.map(c => ({ t: c.t.normalize('NFC').replace(/\s+/g, ' ').trim(), x: (c.a + c.b) / 2 })),
      brk: k === 0 || rights[k - 1] < L + W * 0.86 || lefts[k] > lefts[k - 1] + em * 1.2,
      complex: complex || conf < 100,
      pos: { page, left: lefts[k], top: Math.min(...l.map(i => i.base - i.h * 0.98)), bottom: Math.max(...l.map(i => i.base + i.h * 0.28)) },
    };
  });
}

/** Bỏ số trang và dòng lặp lại ở đầu, cuối trang; trả về vùng thân của từng trang. */
export function stripMargins(pages: Block[][]): { lines: Block[]; body: { top: number; bottom: number }[] } {
  const text = (b: Block) => b.runs.map(r => r.t).join('').trim();
  const sig = (b: Block) => text(b).replace(/\d+/g, '#').replace(/\s+/g, ' ');
  const edge = (b: Block) => b.pos!.bottom < 0.08 ? 'h' : b.pos!.top > 0.92 ? 'f' : '';
  // Trang mở đầu một đề mới: câu đầu tiên là câu 1 và phía trên có dòng thời gian làm bài. Tên đề ở đó không phải tiêu đề chạy.
  const opens = pages.map(p => {
    const q = p.findIndex(b => /^\s*(?:(?:Câu|Bài|Question)\s*)?\d{1,3}\s*[.:(]/iu.test(text(b)));
    return q > 0 && /^\s*(?:(?:Câu|Bài|Question)\s*)?1(?!\d)/iu.test(text(p[q])) && p.slice(0, q).some(b => /thời\s*gian.{0,30}\d+\s*(?:phút|p\b)|time.{0,20}\d+\s*min/iu.test(text(b)));
  });
  const seen = new Map<string, number>();
  for (const p of pages) for (const s of new Set(p.filter(edge).map(b => edge(b) + sig(b)))) seen.set(s, (seen.get(s) ?? 0) + 1);
  const body = pages.map(() => ({ top: 0.01, bottom: 0.99 }));
  const lines = pages.flatMap((p, k) => p.filter(b => {
    const e = edge(b);
    const drop = e && (/^(?:(?:trang|page)\s*)?\d+\s*(?:[/\-]\s*\d+)?$/i.test(text(b)) || (/trang\s*\d|mã đề/i.test(text(b)) && e === 'f') || (seen.get(e + sig(b))! > 1 && !(e === 'h' && opens[k]) && !/^(?:Câu|Bài|Question)/i.test(text(b))));
    if (drop) {
      if (e === 'h') body[k].top = Math.max(body[k].top, b.pos!.bottom);
      else body[k].bottom = Math.min(body[k].bottom, b.pos!.top);
    }
    return !drop;
  }));
  return { lines, body };
}
