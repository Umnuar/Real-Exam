import DOMPurify from 'dompurify';
import { createContext, memo, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getFiles } from '../lib/store.ts';
import type { Crop, Exam, ExamFiles, Question } from '../lib/types.ts';

export const clean = (h: string) => DOMPurify.sanitize(h, { FORBID_TAGS: ['style', 'form', 'input', 'button', 'a'], ADD_ATTR: ['largeop', 'stretchy', 'accent'] });

export const Html = memo(function Html({ html, inline, className = '' }: { html: string; inline?: boolean; className?: string }) {
  const safe = useMemo(() => ({ __html: clean(html) }), [html]);
  return inline ? <span className={'rich ' + className} dangerouslySetInnerHTML={safe} /> : <div className={'rich ' + className} dangerouslySetInnerHTML={safe} />;
});

/** Ô sửa nội dung có hình và công thức. Dán vào chỉ nhận chữ thường. */
export function RichEdit({ html, onSave, label }: { html: string; onSave: (h: string) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current && document.activeElement !== ref.current) ref.current.innerHTML = clean(html); }, [html]);
  return <div ref={ref} className="rich edit" contentEditable role="textbox" aria-multiline aria-label={label} suppressContentEditableWarning
    onPaste={e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }}
    onBlur={() => { const h = clean(ref.current!.innerHTML); if (h !== clean(html)) onSave(h); }} />;
}

export interface Pages { file: Blob; pages: { url: string; w: number; h: number }[] }
const PagesCtx = createContext<Pages | null>(null);
export const usePages = () => useContext(PagesCtx);

export function FilesProvider({ exam, children }: { exam: Exam; children: ReactNode }) {
  const [v, setV] = useState<Pages | null>(null);
  useEffect(() => {
    let urls: string[] = [], live = true;
    getFiles(exam.id).then((f: ExamFiles | undefined) => {
      if (!live || !f) return;
      const pages = f.pages.map(p => ({ url: URL.createObjectURL(p.blob), w: p.w, h: p.h }));
      urls = pages.map(p => p.url);
      setV({ file: f.file, pages });
    });
    return () => { live = false; urls.forEach(u => URL.revokeObjectURL(u)); };
  }, [exam.id]);
  return <PagesCtx value={v}>{children}</PagesCtx>;
}

export function CropView({ crops, alt }: { crops: Crop[]; alt: string }) {
  const p = usePages();
  return <div className="crops">{crops.map((c, i) => {
    const pg = p?.pages[c.page];
    const w = c.x1 - c.x0, h = c.y1 - c.y0;
    return <div key={i} className="crop" style={{ aspectRatio: `${(pg?.w ?? 1600) * w} / ${(pg?.h ?? 2263) * h}` }}>
      {pg && <img src={pg.url} alt={i ? '' : alt} draggable={false} style={{ width: `${100 / w}%`, left: `${-c.x0 / w * 100}%`, top: `${-c.y0 / h * 100}%` }} />}
    </div>;
  })}</div>;
}

export const needsReview = (q: Question) => q.flags.length > 0 && !q.reviewed;
export const pointsUnclear = (e: Exam) => e.sections.filter(s => !s.pointsOk && s.questions.some(q => !q.pointsFromFile));
export const go = (h: string) => { location.hash = h; };

export function Switch<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: [T, string][]; label: string }) {
  return <div className="switch" role="group" aria-label={label}>
    {items.map(([v, t]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}
  </div>;
}

export function Missing({ what }: { what: string }) {
  return <main className="page"><h1>Không tìm thấy {what}</h1><p>Dữ liệu chỉ lưu trên trình duyệt đã tải đề lên. Có thể bạn đang dùng máy khác hoặc đã xoá.</p><p><a className="btn" href="#/">Về trang đầu</a></p></main>;
}
