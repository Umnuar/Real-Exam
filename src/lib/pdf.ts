import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Block } from './rich.ts';
import type { Crop, Exam, ExamFiles } from './types.ts';
import { type Item, buildLines, stripMargins } from './pdfLines.ts';
import { type Range, segment } from './segment.ts';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const V = import.meta.env.BASE_URL + 'vendor/';
const WIDTH = 1600;

export type Progress = (msg: string, ratio: number) => void;

interface PageData { blob: Blob; w: number; h: number; ink: Ink; items: Item[] }

/** Bản đồ mực thu gọn: mỗi hàng điểm ảnh có bao nhiêu điểm tối, tính cả khi đã che phần chữ. */
interface Ink { h: number; row: Uint16Array; rest: Uint16Array; left: Uint16Array; right: Uint16Array }

function inkOf(ctx: CanvasRenderingContext2D, w: number, h: number, items: Item[]): Ink {
  const d = ctx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (const i of items) {
    const x0 = Math.max(0, Math.floor((i.x - 0.002) * w)), x1 = Math.min(w, Math.ceil((i.x + i.w + 0.002) * w));
    const y0 = Math.max(0, Math.floor((i.base - i.h * 1.15) * h)), y1 = Math.min(h, Math.ceil((i.base + i.h * 0.4) * h));
    for (let y = y0; y < y1; y++) mask.fill(1, y * w + x0, y * w + x1);
  }
  const ink: Ink = { h, row: new Uint16Array(h), rest: new Uint16Array(h), left: new Uint16Array(h).fill(w), right: new Uint16Array(h) };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y * w + x) * 4;
    if (d[p] * 0.3 + d[p + 1] * 0.59 + d[p + 2] * 0.11 > 170) continue;
    ink.row[y]++;
    if (!mask[y * w + x]) ink.rest[y]++;
    if (x < ink.left[y]) ink.left[y] = x;
    if (x > ink.right[y]) ink.right[y] = x;
  }
  return ink;
}

export async function parsePdf(file: Blob, fileName: string, progress: Progress): Promise<{ exam: Omit<Exam, 'id' | 'createdAt'>; files: ExamFiles }> {
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    fontExtraProperties: true, cMapUrl: V + 'pdf/cmaps/', cMapPacked: true, standardFontDataUrl: V + 'pdf/standard_fonts/', wasmUrl: V + 'pdf/wasm/', iccUrl: V + 'pdf/iccs/',
  });
  const doc = await task.promise.catch(e => {
    throw new Error(e?.name === 'PasswordException' ? 'File PDF này đặt mật khẩu. Hãy gỡ mật khẩu rồi tải lại.' : 'Không mở được file PDF. File có thể bị hỏng.');
  });
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const pages: PageData[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    progress(`Đang đọc trang ${n}/${doc.numPages}`, (n - 1) / doc.numPages);
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: WIDTH / base.width });
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    const items: Item[] = [];
    for (const it of (await page.getTextContent()).items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const m = pdfjs.Util.transform(base.transform, it.transform);
      const h = Math.hypot(m[2], m[3]);
      if (Math.abs(m[1]) > Math.abs(m[0])) continue; // chữ xoay dọc, giữ trong ảnh cắt
      let font = '';
      try { font = page.commonObjs.has(it.fontName) ? page.commonObjs.get(it.fontName)?.name ?? '' : ''; } catch { /* phông chưa nạp */ }
      items.push({ t: it.str, x: m[4] / base.width, w: it.width / base.width, base: m[5] / base.height, h: h / base.height, font });
    }
    pages.push({ items, w: canvas.width, h: canvas.height, ink: inkOf(ctx, canvas.width, canvas.height, items), blob: await toBlob(canvas) });
    page.cleanup();
  }
  await task.destroy();

  let result = assemble(pages, fileName, false);
  const found = result.sections.reduce((n, s) => n + s.questions.length, 0);
  // Không có lớp chữ (scan), hoặc phông cũ đọc ra chữ hỏng: nhận dạng lại từ ảnh.
  if (found < 2) {
    await ocr(pages, progress);
    const again = assemble(pages, fileName, true);
    if (again.sections.reduce((n, s) => n + s.questions.length, 0) >= found) result = again;
  }
  return { exam: result, files: { file, pages: pages.map(({ blob, w, h }) => ({ blob, w, h })) } };
}

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Trình duyệt không lưu được ảnh trang.'))), 'image/webp', 0.9));

async function ocr(pages: PageData[], progress: Progress) {
  const { createWorker } = await import('tesseract.js');
  progress('Đề là bản scan, đang nạp bộ nhận dạng chữ tiếng Việt', 0);
  let current = 0;
  const abs = (p: string) => new URL(V + 'ocr/' + p, location.href).href;
  const worker = await createWorker('vie', 1, {
    workerPath: abs('worker.min.js'), corePath: abs('core'), langPath: abs('lang'),
    logger: m => { if (m.status === 'recognizing text') progress(`Đang nhận dạng chữ trang ${current + 1}/${pages.length}`, (current + m.progress) / pages.length); },
  });
  try {
    await worker.setParameters({ preserve_interword_spaces: '1' });
    for (const [k, p] of pages.entries()) {
      current = k;
      const { data } = await worker.recognize(p.blob, {}, { blocks: true, text: false });
      p.items = [];
      for (const l of (data.blocks ?? []).flatMap(b => b.paragraphs).flatMap(x => x.lines)) {
        const h = (l.bbox.y1 - l.bbox.y0) / p.h;
        const base = l.baseline ? (l.baseline.y0 + l.baseline.y1) / 2 / p.h : l.bbox.y1 / p.h - h * 0.2;
        // Dòng OCR đã là một dòng hoàn chỉnh; lấy cỡ chữ theo chiều cao dòng, chặn dòng cao bất thường.
        for (const w of l.words) p.items.push({ t: w.text, x: w.bbox.x0 / p.w, w: (w.bbox.x1 - w.bbox.x0) / p.w, base, h: Math.min(h, 0.018) * 0.8, conf: Math.min(99, w.confidence) });
      }
    }
  } finally { await worker.terminate(); }
}

function assemble(pages: PageData[], fileName: string, scanned: boolean): Omit<Exam, 'id' | 'createdAt'> {
  const { lines, body } = stripMargins(pages.map((p, k) => buildLines(p.items, k)));
  const seg = segment(lines, { wrap: true, fileName });
  const flow = new Flow(pages.map(p => p.ink), pages.map(p => p.w), body, lines);
  const warnings = [...seg.warnings];
  if (scanned) warnings.unshift('Đề là bản scan hoặc dùng phông chữ cũ. Web nhận dạng chữ từ ảnh nên cần soát lại mọi câu.');

  const sections = seg.sections.map(s => ({
    ...s,
    introCrops: seg.ranges.intro.has(s.id) ? flow.crops(seg.ranges.intro.get(s.id)!) : undefined,
    questions: s.questions.map(q => {
      const r = seg.ranges.question.get(q.id)!, c = seg.ranges.context.get(q.id);
      const crops = flow.crops(r);
      const complex = lines.slice(r.from, r.to).some(b => b.complex);
      const figure = flow.extraInk(crops) > 60;
      const flags = [...q.flags];
      if (scanned) flags.unshift('Đọc từ bản scan');
      const image = scanned || complex || figure;
      // Nội dung nằm trong ảnh cắt, nên ô chọn phải đủ kể cả khi máy đọc sót chữ cái.
      const need = q.type === 'mcq' || q.type === 'tf' ? Math.max(scanned ? 4 : 0, ...s.questions.filter(x => x.type === q.type).map(x => x.options.length)) : 0;
      const options = [...q.options];
      while (image && options.length < need) options.push({ key: 'ABCDEF'[options.length], html: '' });
      if (q.type === 'tf') options.forEach(o => { o.key = o.key.toLowerCase(); });
      return {
        ...q, flags, crops, options,
        // Có công thức, hình hay bảng thì dùng thẳng ảnh cắt từ đề, không dùng chữ máy đọc.
        display: image ? 'image' as const : 'text' as const,
        contextCrops: c ? flow.crops(c) : undefined,
      };
    }),
  }));
  const tailCrop = seg.tail !== null ? flow.start(seg.tail) : undefined;
  return {
    title: seg.title, header: seg.header, headerCrops: seg.ranges.header.to ? flow.crops(seg.ranges.header) : undefined, footer: seg.footer,
    minutes: seg.minutes, minutesFromFile: seg.minutes !== null, sections, warnings, leak: seg.leak, tailAt: tailCrop,
    kind: 'pdf', scanned, fileName, ready: false,
  };
}

/** Quy đổi "từ dòng i đến dòng j" thành các vùng ảnh, tính cả hình không có chữ nằm giữa. */
class Flow {
  private x0: number; private x1: number;
  private ink: Ink[]; private body: { top: number; bottom: number }[]; private lines: Block[];
  constructor(ink: Ink[], widths: number[], body: { top: number; bottom: number }[], lines: Block[]) {
    this.ink = ink; this.body = body; this.lines = lines;
    let l = 1, r = 0;
    ink.forEach((k, p) => {
      for (let y = Math.floor(body[p].top * k.h); y < body[p].bottom * k.h; y++) if (k.row[y] && k.row[y] < widths[p] * 0.6) {
        l = Math.min(l, k.left[y] / widths[p]); r = Math.max(r, k.right[y] / widths[p]);
      }
    });
    this.x0 = Math.max(0, l - 0.004); this.x1 = Math.min(1, r + 0.012);
    if (this.x0 >= this.x1) { this.x0 = 0; this.x1 = 1; }
  }
  /** Mép trên của dòng, dời tới khoảng trắng gần nhất để không cắt phạm tử số hay dấu mũ. */
  start(i: number): { page: number; y: number } {
    const p = this.lines[i].pos!, k = this.ink[p.page];
    const from = Math.round(p.top * k.h);
    const min = Math.max(0, from - Math.round(k.h * 0.014));
    let blank = 0;
    for (let y = from + 2; y > min; y--) {
      blank = k.row[y] ? 0 : blank + 1;
      if (blank >= 4) return { page: p.page, y: (y + 1) / k.h };
    }
    return { page: p.page, y: p.top };
  }
  crops(r: Range): Crop[] {
    if (r.from >= r.to) return [];
    const a = r.from === 0 ? { page: 0, y: this.body[0].top } : this.start(r.from);
    const last = this.ink.length - 1;
    const b = r.to < this.lines.length ? this.start(r.to) : { page: last, y: this.body[last].bottom };
    const out: Crop[] = [];
    for (let p = a.page; p <= b.page; p++) {
      const c = this.trim(p, p === a.page ? a.y : this.body[p].top, p === b.page ? b.y : this.body[p].bottom);
      if (c) out.push(c);
    }
    return out;
  }
  private trim(page: number, y0: number, y1: number): Crop | null {
    const k = this.ink[page];
    let a = Math.max(0, Math.floor(y0 * k.h)), b = Math.min(k.h, Math.ceil(y1 * k.h));
    while (a < b && !k.row[a]) a++;
    while (b > a && !k.row[b - 1]) b--;
    if (b - a < 6) return null;
    return { page, x0: this.x0, x1: this.x1, y0: Math.max(0, a - 5) / k.h, y1: Math.min(k.h, b + 5) / k.h };
  }
  extraInk(cs: Crop[]): number {
    let n = 0;
    for (const c of cs) for (let y = Math.floor(c.y0 * this.ink[c.page].h); y < c.y1 * this.ink[c.page].h; y++) n += this.ink[c.page].rest[y] ?? 0;
    return n;
  }
}
