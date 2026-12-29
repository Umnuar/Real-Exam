import { useEffect, useRef, type ReactNode } from 'react';
import type { Attempt } from '../lib/types.ts';
import { esc, mathText, plain } from '../lib/rich.ts';
import { type Group, fillGaps, hasGaps } from '../lib/passages.ts';
import { CropView, Html } from './common.tsx';

/** Đoạn văn dài được ghim bên cạnh (điện thoại: phía trên) trong lúc làm các câu của nó. */
export function PassageGroup({ g, a, children }: { g: Group; a: Attempt; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (box.current) box.current.open = true; }, [g.id]);
  if (!g.html && !g.crops?.length || g.intro && !g.long) return <>{children}</>;
  const html = !g.image && hasGaps(g.html) ? fillGaps(g.html, n => {
    const q = g.qs.find(x => x.num === n);
    if (!q) return null;
    const v = a.answers[q.id]?.trim() ?? '';
    return esc(q.type === 'mcq' ? plain(q.options.find(o => o.key === v)?.html ?? '') || v : v);
  }) : g.html;
  const body = g.image ? <CropView crops={g.crops!} alt={mathText(g.html)} /> : <Html html={html} />;
  if (!g.long) return <><div className="context">{body}</div>{children}</>;
  // Ảnh cắt từ đề cần đủ bề ngang mới đọc được nên xếp trên dưới, không chia đôi.
  return <div className={'reading' + (g.image || g.qs.some(q => q.display === 'image') ? ' stack' : '')}>
    <details className="passage" ref={box}>
      <summary>Đoạn văn, câu {g.qs[0].num}{g.qs.length > 1 && ` đến ${g.qs[g.qs.length - 1].num}`}</summary>
      <div className="scroll" tabIndex={0} role="region" aria-label="Đoạn văn" onClick={e => {
        const n = (e.target as HTMLElement).closest<HTMLElement>('.gap')?.dataset.q;
        const q = n && g.qs.find(x => x.num === Number(n));
        if (q) document.getElementById(q.id)?.scrollIntoView({ block: 'center' });
      }}>{body}</div>
    </details>
    <div>{children}</div>
  </div>;
}
