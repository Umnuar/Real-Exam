import { useEffect, useRef, useState } from 'react';
import type { Crop, Exam, Question } from '../lib/types.ts';
import { plain } from '../lib/rich.ts';
import { CropView, usePages } from './common.tsx';

const norm = (s: string) => s.normalize('NFC').replace(/\s+/g, '').toLowerCase();

/** Đề gốc. hideKey: cắt bỏ phần đáp án khi đang làm bài. focus: câu cần cuộn tới. */
export function Original({ exam, hideKey, focus, draw, onDraw }: {
  exam: Exam; hideKey?: boolean; focus?: { q: Question; n: number } | null; draw?: boolean; onDraw?: (c: Crop) => void;
}) {
  if (hideKey && exam.leak === 'inline')
    return <div className="notice"><p><b>Đề gốc tạm khoá.</b> File này in đáp án hoặc lời giải lẫn trong từng câu. Bạn xem được sau khi nộp bài.</p></div>;
  return exam.kind === 'pdf'
    ? <PdfOriginal exam={exam} hideKey={hideKey} focus={focus} draw={draw} onDraw={onDraw} />
    : <DocxOriginal exam={exam} hideKey={hideKey} focus={focus} />;
}

function PdfOriginal({ exam, hideKey, focus, draw, onDraw }: Parameters<typeof Original>[0]) {
  const p = usePages();
  const root = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ page: number; x0: number; y0: number; x: number; y: number } | null>(null);
  const crops = focus?.q.crops ?? [];
  const ready = !!p;
  useEffect(() => {
    if (ready && focus?.q.crops?.length) root.current?.querySelector('.spot')?.scrollIntoView({ block: 'center' });
  }, [focus?.n, ready]);
  if (!p) return <p className="wait">Đang mở đề gốc…</p>;
  const tail = hideKey ? exam.tailAt : undefined;
  const at = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  return <div ref={root} className={'sheets' + (draw ? ' drawing' : '')}>
    {p.pages.map((pg, i) => {
      if (tail && (i > tail.page || (i === tail.page && tail.y < 0.03))) return null;
      const full = !(tail && i === tail.page);
      return <div key={i} className="sheet"
        onPointerDown={e => { if (!draw) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); const { x, y } = at(e); setBox({ page: i, x0: x, y0: y, x, y }); }}
        onPointerMove={e => { if (box?.page === i) setBox({ ...box, ...at(e) }); }}
        onPointerUp={() => {
          if (box && Math.abs(box.x - box.x0) > 0.03 && Math.abs(box.y - box.y0) > 0.008)
            onDraw?.({ page: i, x0: Math.min(box.x, box.x0), x1: Math.max(box.x, box.x0), y0: Math.min(box.y, box.y0), y1: Math.max(box.y, box.y0) });
          setBox(null);
        }}>
        {full ? <img src={pg.url} alt={`Trang ${i + 1} của đề gốc`} width={pg.w} height={pg.h} draggable={false} />
          : <CropView crops={[{ page: i, x0: 0, x1: 1, y0: 0, y1: tail!.y }]} alt={`Trang ${i + 1} của đề gốc`} />}
        {full && crops.filter(c => c.page === i).map((c, k) => <i key={k} className="spot" style={rect(c)} />)}
        {!full && crops.filter(c => c.page === i && c.y0 < tail!.y).map((c, k) => <i key={k} className="spot" style={rect({ ...c, y0: c.y0 / tail!.y, y1: Math.min(1, c.y1 / tail!.y) })} />)}
        {box?.page === i && <i className="spot" style={rect({ page: i, x0: Math.min(box.x, box.x0), x1: Math.max(box.x, box.x0), y0: Math.min(box.y, box.y0), y1: Math.max(box.y, box.y0) })} />}
      </div>;
    })}
  </div>;
}

const rect = (c: Crop) => ({ left: `${c.x0 * 100}%`, width: `${(c.x1 - c.x0) * 100}%`, top: `${c.y0 * 100}%`, height: `${(c.y1 - c.y0) * 100}%` });

function DocxOriginal({ exam, hideKey, focus }: Parameters<typeof Original>[0]) {
  const p = usePages();
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'load' | 'ok' | 'locked' | 'error'>('load');
  const [scale, setScale] = useState({ k: 1, h: 0 });
  useEffect(() => {
    if (!p) return;
    let live = true;
    (async () => {
      const { renderAsync } = await import('docx-preview');
      const box = document.createElement('div');
      await renderAsync(p.file, box, box, { inWrapper: false, ignoreLastRenderedPageBreak: false, useBase64URL: true, renderAltChunks: false, experimental: false });
      if (!live || !ref.current) return;
      if (hideKey && exam.leak === 'tail' && !cutTail(box, exam.tailText ?? '')) return setState('locked');
      ref.current.replaceChildren(box);
      setState('ok');
    })().catch(() => live && setState('error'));
    return () => { live = false; };
  }, [p, hideKey, exam.id]);

  // Trang Word có khổ cố định, thu nhỏ cho vừa khung.
  useEffect(() => {
    const el = ref.current;
    if (!el || state !== 'ok') return;
    const fit = () => {
      const page = el.querySelector<HTMLElement>('section');
      const inner = el.firstElementChild as HTMLElement | null;
      if (page && inner) { const k = Math.min(1.25, el.parentElement!.clientWidth / page.offsetWidth); setScale({ k, h: inner.scrollHeight * k }); }
    };
    const o = new ResizeObserver(fit);
    o.observe(el.parentElement!);
    fit();
    return () => o.disconnect();
  }, [state]);

  useEffect(() => {
    if (state !== 'ok' || !focus || !ref.current) return;
    ref.current.querySelectorAll('.spot-p').forEach(e => e.classList.remove('spot-p'));
    const hit = locate(ref.current, exam, focus.q);
    hit?.classList.add('spot-p');
    hit?.scrollIntoView({ block: 'center' });
  }, [focus?.n, state, scale.k]);

  return <div className="word">
    {state === 'load' && <p className="wait">Đang mở đề gốc…</p>}
    {state === 'error' && <p className="notice">Không hiển thị được file Word này. Bản làm bài vẫn dùng bình thường.</p>}
    {state === 'locked' && <div className="notice"><b>Đề gốc tạm khoá.</b> Web chưa tách được phần đáp án ở cuối file. Bạn xem được sau khi nộp bài.</div>}
    <div style={{ height: scale.h || undefined }}><div ref={ref} style={{ transform: `scale(${scale.k})`, transformOrigin: '0 0', width: 'max-content' }} /></div>
  </div>;
}

function cutTail(root: HTMLElement, text: string): boolean {
  const t = norm(text);
  const start = t && [...root.querySelectorAll('p')].find(p => norm(p.textContent ?? '') === t);
  if (!start) return false;
  for (let n: Node = start; n !== root; n = n.parentNode!) while (n.nextSibling) n.nextSibling.remove();
  start.remove();
  return true;
}

function locate(root: HTMLElement, exam: Exam, q: Question): Element | undefined {
  const all = exam.sections.flatMap(s => s.questions);
  const ps = [...root.querySelectorAll('p')].map(e => ({ e, t: norm(e.textContent ?? '') }));
  const label = norm(q.label);
  const nth = all.filter(x => norm(x.label) === label).indexOf(q);
  const byLabel = label ? ps.filter(p => p.t.startsWith(label)) : [];
  if (byLabel[nth]) return byLabel[nth].e;
  const stem = norm(plain(q.stem.split(/<math|<img/)[0])).slice(0, 25);
  return stem.length > 4 ? ps.find(p => p.t.includes(stem))?.e : undefined;
}
