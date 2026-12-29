import type { Attempt, Question, Section } from '../lib/types.ts';
import { fmt, type Mark } from '../lib/grade.ts';
import { mathText } from '../lib/rich.ts';
import { CropView, Html } from './common.tsx';

const TYPE_NAME = { mcq: 'Trắc nghiệm', tf: 'Đúng/sai', short: 'Trả lời ngắn', essay: 'Tự luận' };
export { TYPE_NAME };

export const altOf = (q: Question) => `${q.label} ${mathText(q.stem)} ${q.options.map(o => `${o.key}. ${mathText(o.html)}`).join(' ')}`;

/** Nội dung câu đúng như đề: chữ, hoặc ảnh cắt nguyên từ đề gốc. */
export function QuestionView({ q, value = '', onChange, mark, photos, onPhotos, extra, bare }: {
  /** Đoạn văn đã hiện bên cạnh nên không lặp lại. */
  bare?: boolean;
  q: Question; value?: string; onChange?: (v: string) => void; mark?: Mark;
  photos?: string[]; onPhotos?: (files: FileList | null, remove?: number) => void; extra?: React.ReactNode;
}) {
  const image = q.display === 'image' && !!q.crops?.length;
  const done = !!mark;
  const showKey = done && mark.status !== 'nokey';
  return <>
    {!bare && (q.context || q.contextCrops?.length) && <div className="context">
      {image && q.contextCrops?.length ? <CropView crops={q.contextCrops} alt={mathText(q.context ?? '')} /> : <Html html={q.context ?? ''} />}
    </div>}
    <div className="qhead"><b className={image ? 'sr' : ''}>{q.label || `Câu ${q.num}`}</b><span className="pts">{fmt(q.points)} điểm</span>{extra}</div>
    {image ? <CropView crops={q.crops!} alt={altOf(q)} /> : <Html html={q.stem} />}

    {q.type === 'mcq' && <div className={'options' + (image ? ' bare' : '')} role="radiogroup" aria-label={`Phương án ${q.label}`}>
      {q.options.map(o => {
        const sel = value === o.key;
        const cls = showKey ? (o.key === q.answer ? ' right' : sel ? ' wrong' : '') : '';
        return <button key={o.key} type="button" role="radio" aria-checked={sel} disabled={!onChange} className={'option' + cls} onClick={() => onChange?.(sel ? '' : o.key)}>
          <span className="bubble">{o.key}</span>{!image && <Html inline html={o.html} />}
        </button>;
      })}
    </div>}

    {q.type === 'tf' && <div className={'tf' + (image ? ' bare' : '')}>
      {q.options.map((o, i) => {
        const v = value[i];
        const set = (c: string) => {
          const a = q.options.map((_, k) => (/[DS]/.test(value[k] ?? '') ? value[k] : '?'));
          a[i] = a[i] === c ? '?' : c;
          onChange?.(a.join(''));
        };
        return <div key={o.key} className="tfrow">
          <span className="tfkey">{o.key})</span>
          {!image && <Html inline html={o.html} />}
          <span className="tfbtns" role="group" aria-label={`Ý ${o.key}`}>
            {(['D', 'S'] as const).map(c => {
              const cls = showKey ? (q.answer[i] === c ? ' right' : v === c ? ' wrong' : '') : '';
              return <button key={c} type="button" aria-pressed={v === c} disabled={!onChange} className={'pick' + cls} onClick={() => set(c)}>{c === 'D' ? 'Đúng' : 'Sai'}</button>;
            })}
          </span>
        </div>;
      })}
    </div>}
    {q.after && !image && <Html html={q.after} />}

    {q.type === 'short' && <label className={'short' + (q.open ? ' open' : '')}>{q.en ? 'Trả lời' : 'Đáp số'}
      <input value={value} readOnly={!onChange} inputMode="text" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} lang={q.en ? 'en' : undefined} onChange={e => onChange?.(e.target.value)}
        className={showKey ? (mark.status === 'correct' ? 'right' : mark.status === 'wrong' || mark.status === 'blank' ? 'wrong' : '') : ''} />
    </label>}

    {q.type === 'essay' && (onChange || done) && <div className="essay">
      {onChange ? <textarea value={value} rows={7} spellCheck={q.en ? false : undefined} autoCorrect={q.en ? 'off' : undefined} lang={q.en ? 'en' : undefined} aria-label={`Bài làm ${q.label}`} placeholder="Viết bài làm ở đây, hoặc chụp ảnh bài viết tay." onChange={e => onChange(e.target.value)} />
        : value ? <div className="work">{value}</div> : !photos?.length && <p className="muted">Không có bài làm.</p>}
      {value.trim() && <p className="muted">{value.trim().split(/\s+/).length} từ</p>}
      {!!photos?.length && <div className="photos">{photos.map((s, i) => <figure key={i}>
        <a href={s} target="_blank" rel="noreferrer" onClick={e => { e.preventDefault(); openImage(s); }}><img src={s} alt={`Ảnh bài làm ${i + 1}`} /></a>
        {onPhotos && <button type="button" className="link" onClick={() => onPhotos(null, i)}>Xoá ảnh {i + 1}</button>}
      </figure>)}</div>}
      {onPhotos && <label className="btn small">Thêm ảnh bài làm<input type="file" accept="image/*" multiple hidden onChange={e => { onPhotos(e.target.files); e.target.value = ''; }} /></label>}
    </div>}
  </>;
}

/** Trình duyệt chặn mở data: ở tab mới, nên đổi sang blob. */
async function openImage(src: string) {
  const w = open('', '_blank');
  const url = URL.createObjectURL(await (await fetch(src)).blob());
  if (w) w.location.href = url;
}

export function SectionHead({ s, noIntro }: { s: Section; noIntro?: boolean }) {
  if (!s.title && (noIntro || !s.intro)) return null;
  return <header className="sec">
    {s.title && <h2><Html inline html={s.title} /></h2>}
    {s.intro && !noIntro && (s.introCrops?.length && s.questions.some(q => q.display === 'image') && s.intro.length > 400 ? <CropView crops={s.introCrops} alt={mathText(s.intro)} /> : <Html html={s.intro} />)}
  </header>;
}

export const answerOf = (a: Attempt, q: Question) => a.answers[q.id] ?? '';

export function answerText(q: Question): string {
  if (q.type === 'tf') return q.options.map((o, i) => `${o.key}) ${q.answer[i] === 'D' ? 'Đúng' : q.answer[i] === 'S' ? 'Sai' : '?'}`).join('  ');
  return q.answer.replace(/\s*;\s*/g, ' hoặc ');
}
