import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Block } from './rich.ts';
import type { Crop, Exam, ExamFiles, Question } from './types.ts';
import { type Item, buildLines, stripMargins } from './pdfLines.ts';
import { type Range, segment } from './segment.ts';
import { nameParts, splitExams } from './split.ts';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const V = import.meta.env.BASE_URL + 'vendor/';
const WIDTH = 1600;
/** Phóng to ảnh khi nhận dạng, để dấu tiếng Việt và chỉ số không bị nhoè. */
const ZOOM = 1.5;
/** Mẩu vụn của phân số, căn, dấu mũ mà bộ nhận dạng tưởng là chữ. */
const NOISE = /^[ˆ^`´~˜'’‘"“”¬*.,°_<>]+$/;

export type Progress = (msg: string, ratio: number) => void;

interface PageData { blob: Blob; w: number; h: number; ink: Ink; items: Item[] }

/** Bản đồ mực thu gọn: mỗi hàng điểm ảnh có bao nhiêu điểm tối, tính cả khi đã che phần chữ. */
interface Ink { h: number; row: Uint16Array; rest: Uint16Array; left: Uint16Array; right: Uint16Array }

function inkOf(ctx: CanvasRenderingContext2D, w: number, h: number, items: Item[], specks = 0): Ink {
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
  // Bản scan có hạt bụi: hàng chỉ có vài điểm tối coi như trắng.
  if (specks) for (let y = 0; y < h; y++) if (ink.row[y] <= specks) { ink.row[y] = 0; ink.left[y] = w; ink.right[y] = 0; }
  return ink;
}

export async function parsePdf(file: Blob, fileName: string, progress: Progress): Promise<{ exam: Omit<Exam, 'id' | 'createdAt'>; files: ExamFiles }[]> {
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
  const count = (l: typeof result) => l.reduce((n, r) => n + r.exam.sections.reduce((k, s) => k + s.questions.length, 0), 0);
  const found = count(result);
  // Không có lớp chữ (scan), hoặc phông cũ đọc ra chữ hỏng: nhận dạng lại từ ảnh.
  if (found < 2) {
    await ocr(pages, canvas, progress);
    const again = assemble(pages, fileName, true);
    if (count(again) >= found) result = again;
  }
  return result.map(({ exam, first, last }) => ({ exam, files: { file, pages: pages.slice(first, last + 1).map(({ blob, w, h }) => ({ blob, w, h })) } }));
}

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Trình duyệt không lưu được ảnh trang.'))), 'image/webp', 0.9));

/** Góc nghiêng của trang scan (radian): góc làm các dòng chữ tách bạch nhất. */
function skewOf(d: Uint8ClampedArray, w: number, h: number): number {
  const xs: number[] = [], ys: number[] = [];
  for (let y = 0; y < h; y++) for (let x = y % 5; x < w; x += 5) if (d[(y * w + x) * 4] < 140) { xs.push(x - w / 2); ys.push(y); }
  if (xs.length < 500) return 0;
  const score = (a: number) => {
    const t = Math.tan(a), bins = new Float64Array(h + w);
    for (let i = 0; i < xs.length; i++) bins[Math.round(ys[i] - xs[i] * t + w / 4)]++;
    return bins.reduce((s, v) => s + v * v, 0);
  };
  const deg = Math.PI / 180;
  let best = 0, top = score(0) * 1.01;
  for (const [span, step] of [[4, 0.4], [0.4, 0.1], [0.1, 0.05]]) {
    const mid = best;
    for (let a = mid - span * deg; a <= mid + span * deg + 1e-9; a += step * deg) { const s = score(a); if (s > top) { top = s; best = a; } }
  }
  return best;
}

/** Xoá đường kẻ bảng trên bản sao đưa vào bộ nhận dạng, vì khung kẻ làm nó bỏ qua chữ trong ô. */
function eraseRules(img: ImageData) {
  const { data: d, width: w, height: h } = img;
  const dark = new Uint8Array(w * h);
  for (let i = 0; i < dark.length; i++) dark[i] = d[i * 4] < 170 ? 1 : 0;
  const wipe = (i: number) => { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; };
  const scan = (outer: number, inner: number, at: (o: number, k: number) => number, min: number, side: number) => {
    for (let o = 0; o < outer; o++) for (let k = 0, run = 0, gap = 0; k <= inner; k++) {
      if (k < inner && dark[at(o, k)]) { run += gap + 1; gap = 0; continue; }
      if (run && k < inner && gap < 1) { gap++; continue; }
      if (run >= min) for (let j = k - gap - run; j < k; j++) for (let s = -side; s <= side; s++) if (o + s >= 0 && o + s < outer) wipe(at(o + s, j));
      run = 0; gap = 0;
    }
  };
  scan(h, w, (y, x) => y * w + x, w * 0.1, 1);
  scan(w, h, (x, y) => y * w + x, 52, 1);
}

/** Lỗi đọc chữ hay gặp ở hai từ web cần để tách câu và điểm: “Câuễ 3.”, “1,5 điếm”. */
const tidy = (t: string) => t.normalize('NFC').replace(/(\p{L})[ˆ^`´~˜¬*]+$/u, '$1').replace(/^(Câu)\p{L}(?=\d|$)/u, '$1').replace(/^đi[eêếềễ]m(?!\p{L})/u, 'điểm');

async function ocr(pages: PageData[], canvas: HTMLCanvasElement, progress: Progress) {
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
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      canvas.width = p.w; canvas.height = p.h;
      const bmp = await createImageBitmap(p.blob);
      ctx.drawImage(bmp, 0, 0);
      const angle = skewOf(ctx.getImageData(0, 0, p.w, p.h).data, p.w, p.h);
      if (Math.abs(angle) > 0.001) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, p.w, p.h);
        ctx.translate(p.w / 2, p.h / 2); ctx.rotate(-angle); ctx.drawImage(bmp, -p.w / 2, -p.h / 2);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        p.blob = await toBlob(canvas);
      }
      bmp.close();
      p.ink = inkOf(ctx, p.w, p.h, [], 3);
      const img = ctx.getImageData(0, 0, p.w, p.h);
      eraseRules(img);
      ctx.putImageData(img, 0, 0);
      const big = await createImageBitmap(canvas);
      canvas.width = p.w * ZOOM; canvas.height = p.h * ZOOM;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(big, 0, 0, canvas.width, canvas.height);
      big.close();
      const W = canvas.width, H = canvas.height;
      const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
      p.items = [];
      const found = (data.blocks ?? []).flatMap(b => b.paragraphs).flatMap(x => x.lines);
      const words = found.flatMap(l => l.words);
      // Nét của công thức cao có khi bị đọc thành một dòng nữa đè lên chữ thật: bỏ mẩu nhỏ nằm đè lên từ rõ hơn.
      const ghost = (a: (typeof words)[number]) => a.text.length < 4 && words.some(b => {
        if (b === a || b.confidence <= a.confidence) return false;
        const over = (lo: 'x0' | 'y0', hi: 'x1' | 'y1') => Math.min(a.bbox[hi], b.bbox[hi]) - Math.max(a.bbox[lo], b.bbox[lo]);
        return over('x0', 'x1') > (a.bbox.x1 - a.bbox.x0) * 0.3 && over('y0', 'y1') > (b.bbox.y1 - b.bbox.y0) * 0.3;
      });
      for (const l of found) {
        const h = (l.bbox.y1 - l.bbox.y0) / H;
        const base = l.baseline ? (l.baseline.y0 + l.baseline.y1) / 2 / H : l.bbox.y1 / H - h * 0.2;
        // Dòng OCR đã là một dòng hoàn chỉnh; lấy cỡ chữ theo chiều cao dòng, chặn dòng cao bất thường.
        for (const w of l.words) if (!NOISE.test(w.text) && !ghost(w) && (/[\p{L}\p{N}]/u.test(w.text) || w.confidence > 60)) p.items.push({ t: tidy(w.text), x: w.bbox.x0 / W, w: (w.bbox.x1 - w.bbox.x0) / W, base, h: Math.min(h, 0.018) * 0.8, conf: Math.min(99, w.confidence) });
      }
    }
  } finally { await worker.terminate(); }
}

type Draft = Omit<Exam, 'id' | 'createdAt'>;
function assemble(pages: PageData[], fileName: string, scanned: boolean): { exam: Draft; first: number; last: number }[] {
  const { lines, body } = stripMargins(pages.map((p, k) => buildLines(p.items, k)));
  if (scanned) for (const b of lines) {
    const t = b.runs.map(r => r.t).join('');
    // Mẩu chữ lạ chen giữa “Câu” và số câu.
    if (/^\s*Câu\p{L}{1,2}\s*\d{1,3}\s*[.:]/u.test(t)) b.runs = [{ t: t.replace(/^\s*Câu\p{L}{1,2}\s*/u, 'Câu ') }];
  }
  regroup(lines, pages.map(p => p.ink));
  const parts = splitExams(lines);
  if (parts.length < 2) return [{ exam: build(pages, lines, body, fileName, scanned), first: 0, last: pages.length - 1 }];

  /* Nhiều đề: mỗi đề chỉ giữ các trang của mình, phần của đề khác trên trang chung được che đi. */
  const full = new Flow(pages.map(p => p.ink), pages.map(p => p.w), body, lines);
  const out = parts.map(part => {
    const own = lines.slice(part.from, part.to), first = own[0].pos!.page;
    const next = part.to < lines.length ? full.start(part.to) : null;
    const last = next ? Math.max(first, own[own.length - 1].pos!.page) : pages.length - 1;
    const space = body.slice(first, last + 1).map(b => ({ ...b }));
    if (part.from > 0) space[0].top = Math.max(space[0].top, full.start(part.from).y);
    const shared = next?.page === last ? next.y : null;
    if (shared !== null) space[last - first].bottom = Math.min(space[last - first].bottom, shared);
    const exam = build(pages.slice(first, last + 1), own.map(b => ({ ...b, pos: { ...b.pos!, page: b.pos!.page - first } })), space, fileName, scanned, part.key);
    if (part.warning) exam.warnings.push(part.warning);
    if (!exam.tailAt && shared !== null) exam.tailAt = { page: last - first, y: shared };
    return { exam, first, last };
  });
  nameParts(out.map(o => o.exam.title), parts).forEach((t, i) => { out[i].exam.title = t; });
  return out;
}

function build(pages: PageData[], lines: Block[], body: { top: number; bottom: number }[], fileName: string, scanned: boolean, key?: Block[]): Draft {
  const seg = segment(lines, { wrap: true, fileName, key });
  const flow = new Flow(pages.map(p => p.ink), pages.map(p => p.w), body, lines);
  const warnings = [...seg.warnings];
  if (scanned) warnings.unshift('Đề là bản scan hoặc dùng phông chữ cũ. Web nhận dạng chữ từ ảnh nên cần soát lại mọi câu.');

  const sections = seg.sections.map(s => ({
    ...s,
    introImage: seg.ranges.intro.has(s.id) && flow.extraInk(flow.crops(seg.ranges.intro.get(s.id)!)) > 60,
    introCrops: seg.ranges.intro.has(s.id) ? flow.crops(seg.ranges.intro.get(s.id)!) : undefined,
    questions: s.questions.map(q => {
      const r = seg.ranges.question.get(q.id)!, c = seg.ranges.context.get(q.id);
      const crops = flow.crops(r);
      const complex = lines.slice(r.from, r.to).some(b => b.complex);
      const figure = flow.extraInk(crops) > 60;
      const flags = [...q.flags];
      if (scanned) flags.unshift('Đọc từ bản scan');
      const image = scanned || complex || figure;
      // Đủ chữ cái và cả câu hiện bằng ảnh gốc thì chữ máy đọc bị lẫn nhãn của hình không còn quan trọng.
      if (image && !scanned && q.options.length >= 4) flags.splice(0, flags.length, ...flags.filter(f => f !== 'Có phương án bị trống'));
      // Nội dung nằm trong ảnh cắt, nên ô chọn phải đủ kể cả khi máy đọc sót chữ cái.
      const need = q.options[0]?.key === 'T' || q.options[0]?.key === 'Y' ? 0 : q.type === 'mcq' || q.type === 'tf' ? Math.max(scanned ? 4 : 0, ...s.questions.filter(x => x.type === q.type && x.options[0]?.key !== 'T').map(x => x.options.length)) : 0;
      const options = [...q.options];
      while (image && options.length < need) options.push({ key: 'ABCDEF'[options.length], html: '' });
      if (q.type === 'tf') options.forEach(o => { o.key = o.key.toLowerCase(); });
      return {
        ...q, flags, crops, options,
        // Có công thức, hình hay bảng thì dùng thẳng ảnh cắt từ đề, không dùng chữ máy đọc.
        display: image ? 'image' as const : 'text' as const,
        contextImage: !!c && flow.extraInk(flow.crops(c)) > 60,
        contextCrops: c ? flow.crops(c) : undefined,
      };
    }),
  }));
  if (scanned && (key || seg.tail !== null)) keyByOrder(key ?? lines.slice(seg.tail!), sections.flatMap(s => s.questions));
  const tailCrop = seg.tail !== null ? flow.start(seg.tail) : undefined;
  return {
    title: seg.title, header: seg.header, headerCrops: seg.ranges.header.to ? flow.crops(seg.ranges.header) : undefined, footer: seg.footer,
    script: seg.script, minutes: seg.minutes, minutesFromFile: seg.minutes !== null, sections, warnings, leak: seg.leak, tailAt: tailCrop,
    kind: 'pdf', scanned, fileName, ready: false,
  };
}

/** Bảng đáp án scan hay bị đọc sai hàng số câu. Nếu hàng đáp án có đúng bằng số câu trắc nghiệm thì ghép theo thứ tự. */
function keyByOrder(tail: Block[], qs: Question[]) {
  const mcq = qs.filter(q => q.type === 'mcq');
  if (!mcq.length || mcq.some(q => q.answer)) return;
  const rows = tail.map(b => /^\s*(?:Đáp\s*án|Đ\/?A)\s*[:.]?((?:[\s.,|]*[A-D](?![\p{Ll}\d]))+)[\s.,|]*$/u.exec(b.runs.map(r => r.t).join(''))?.[1] ?? '');
  const keys = rows.join('').replace(/[^A-D]/g, '');
  if (keys.length !== mcq.length) return;
  mcq.forEach((q, i) => { q.answer = keys[i]; q.answerSource = 'file'; q.flags.push('Đáp án ghép theo thứ tự trong bảng scan, cần kiểm tra'); });
}

/** Công thức cao (hệ phương trình, chữ trên mũi tên) có dòng nằm phía trên dòng “Câu …”. Trả các dòng đó về đúng câu. */
function regroup(lines: Block[], ink: Ink[]) {
  const text = (b: Block) => b.runs.map(r => r.t).join('').trim();
  const blank = (k: Ink, from: number, to: number) => {
    let n = 0, best = 0;
    for (let y = Math.round(from * k.h); y < to * k.h; y++) { n = k.row[y] ? 0 : n + 1; best = Math.max(best, n); }
    return best;
  };
  const mid = (b: Block) => (b.pos!.top + b.pos!.bottom) / 2;
  for (let i = 1; i < lines.length; i++) {
    if (!/^(?:Câu|Bài|Question)\s*\d+/i.test(text(lines[i]))) continue;
    const head = lines[i], page = head.pos!.page, k = ink[page];
    let n = 0;
    while (n < 3 && i - n - 1 > 0) {
      const f = lines[i - n - 1], up = lines[i - n - 2], t = text(f);
      if (f.pos!.page !== page || (f.pos!.left ?? 1) < (head.pos!.left ?? 0) + 0.03 || t.length > 60 || /^[A-Da-d]\s*[.)]|^(?:PHẦN|HẾT|Mã đề|Đề số|Môn|Thời gian|Trang)|\p{L}{2,}\s+\p{L}{3,}\s+\p{L}{2,}/iu.test(t)) break;
      const below = blank(k, mid(f), mid(n ? lines[i - n] : head)), above = up?.pos!.page === page ? blank(k, mid(up), mid(f)) : 99;
      if (below > k.h * 0.006 || below * 1.5 > above) break;
      n++;
    }
    if (!n) continue;
    const moved = lines.splice(i - n, n);
    lines.splice(i - n + 1, 0, ...moved.map(b => ({ ...b, brk: false })));
    head.complex = true;
    head.pos = { ...head.pos!, top: Math.min(head.pos!.top, ...moved.map(b => b.pos!.top)) };
  }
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
    const min = Math.max(0, from - Math.round(k.h * 0.016));
    // Lấy khe trắng rộng nhất: khe hẹp có thể nằm giữa chữ và dấu mũ hay tử số của chính dòng này.
    let blank = 0, best = 0, at = 0;
    for (let y = from + 2; y > min; y--) {
      blank = k.row[y] ? 0 : blank + 1;
      if (blank > best) { best = blank; at = y; }
    }
    return { page: p.page, y: best >= 3 ? (at + best / 2) / k.h : p.top };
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
