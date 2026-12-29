import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Attempt, Exam, Question } from '../lib/types.ts';
import { getAttempt, getExam, saveAttempt } from '../lib/store.ts';
import { isAnswered } from '../lib/grade.ts';
import { FilesProvider, Html, Missing, Switch, go } from './common.tsx';
import { Original } from './Original.tsx';
import { QuestionView, SectionHead, answerOf } from './QuestionView.tsx';
import { shrinkPhoto } from './ai.ts';
import { groupsOf } from '../lib/passages.ts';
import { PassageGroup } from './Passage.tsx';
import { Player } from './Listening.tsx';

export function Take({ id }: { id: string }) {
  const [data, setData] = useState<{ a: Attempt; e: Exam } | null | undefined>(null);
  useEffect(() => {
    (async () => {
      const a = await getAttempt(id), e = a && await getExam(a.examId);
      if (a?.submittedAt) return go(`#/ket-qua/${id}`);
      setData(a && e ? { a, e } : undefined);
    })();
  }, [id]);
  if (data === null) return null;
  if (!data) return <Missing what="bài làm này" />;
  return <FilesProvider exam={data.e}><Sheet exam={data.e} initial={data.a} /></FilesProvider>;
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), p = (n: number) => String(n).padStart(2, '0');
  return (h ? h + ':' : '') + p(Math.floor(s / 60) % 60) + ':' + p(s % 60);
};

function Sheet({ exam, initial }: { exam: Exam; initial: Attempt }) {
  const [a, setA] = useState(initial);
  const [view, setView] = useState<'goc' | 'lam'>('lam');
  const [focus, setFocus] = useState<{ q: Question; n: number } | null>(null);
  const [saved, setSaved] = useState<'ok' | 'wait' | 'fail'>('ok');
  const [now, setNow] = useState(Date.now());
  const [photoError, setPhotoError] = useState('');
  const latest = useRef(initial), timer = useRef(0), done = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    timer.current = 0;
    if (done.current) return;
    try { await saveAttempt(latest.current); setSaved(timer.current ? 'wait' : 'ok'); } catch { setSaved('fail'); }
  }, []);
  const update = (f: (a: Attempt) => Attempt) => {
    if (done.current) return;
    latest.current = f(latest.current);
    setA(latest.current);
    setSaved('wait');
    clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 300);
  };
  const submit = useCallback(async () => {
    if (done.current) return;
    clearTimeout(timer.current);
    const d = latest.current.deadline;
    latest.current = { ...latest.current, submittedAt: d ? Math.min(Date.now(), d) : Date.now() };
    try { await saveAttempt(latest.current); done.current = true; go(`#/ket-qua/${latest.current.id}`); }
    catch { latest.current = { ...latest.current, submittedAt: null }; setSaved('fail'); }
  }, []);

  useEffect(() => {
    document.title = exam.title;
    const hide = () => { if (timer.current) flush(); };
    addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', hide);
    return () => { hide(); removeEventListener('pagehide', hide); document.removeEventListener('visibilitychange', hide); };
  }, []);
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      if (latest.current.deadline && Date.now() >= latest.current.deadline) submit();
    }, 500);
    return () => clearInterval(t);
  }, []);

  const ids = useMemo(() => new Set(a.questionIds), [a.questionIds]);
  const sections = exam.sections.map(s => ({ s, qs: s.questions.filter(q => ids.has(q.id)) })).filter(x => x.qs.length);
  const qs = sections.flatMap(x => x.qs);
  const groups = useMemo(() => new Map(exam.sections.map(s => [s.id, groupsOf(s).map(g => ({ ...g, qs: g.qs.filter(q => ids.has(q.id)) })).filter(g => g.qs.length)])), [exam, ids]);
  const wide = [...groups.values()].flat().some(g => g.long);
  const heard = sections.find(x => x.s.listening)?.s.id;
  const blank = qs.filter(q => !isAnswered(q, a));
  const marked = qs.filter(q => a.marked[q.id]);

  const show = (q: Question) => {
    setFocus(f => ({ q, n: (f?.n ?? 0) + 1 }));
    if (view === 'lam') document.getElementById(q.id)?.scrollIntoView({ block: 'start' });
  };
  // Chuyển bản nào cũng đứng đúng câu đang xem.
  const flip = (v: 'goc' | 'lam') => {
    if (v === view) return;
    if (v === 'goc') {
      const q = qs.find(x => (document.getElementById(x.id)?.getBoundingClientRect().bottom ?? 0) > 140);
      if (q) setFocus(f => ({ q, n: (f?.n ?? 0) + 1 }));
    }
    setView(v);
  };
  useEffect(() => { if (view === 'lam' && focus) document.getElementById(focus.q.id)?.scrollIntoView({ block: 'start' }); }, [view]);

  const photos = (q: Question) => async (files: FileList | null, remove?: number) => {
    setPhotoError('');
    if (remove !== undefined) return update(x => ({ ...x, photos: { ...x.photos, [q.id]: (x.photos[q.id] ?? []).filter((_, i) => i !== remove) } }));
    try {
      const add = await Promise.all([...files ?? []].map(shrinkPhoto));
      update(x => ({ ...x, photos: { ...x.photos, [q.id]: [...(x.photos[q.id] ?? []), ...add].slice(0, 10) } }));
    } catch { setPhotoError(q.id); }
  };
  const remain = a.deadline ? a.deadline - now : null;

  return <div className="take">
    <header className="bar">
      <a href="#/" className="home-link" title="Bài được lưu, đồng hồ vẫn chạy">Real Exam</a>
      <span className="grow title">{exam.title}</span>
      <Switch label="Kiểu xem" value={view} onChange={flip} items={[['goc', 'Đề gốc'], ['lam', 'Bản làm bài']]} />
      <span className={'clock' + (remain !== null && remain < 300000 ? ' hurry' : '')} role="timer" aria-label="Thời gian">{remain !== null ? clock(remain) : clock(now - a.startedAt)}</span>
      <button type="button" className="btn primary" onClick={() => dialog.current?.showModal()}>Nộp bài</button>
    </header>
    <div className={'desk' + (wide ? ' wide' : '')}>
      <nav className="answers" aria-label="Bảng số câu">
        {sections.map(({ s, qs }, i) => <div key={s.id}>
          {sections.length > 1 && <h3>Phần {exam.sections.indexOf(s) + 1}</h3>}
          <div className="nums">{qs.map(q => <button key={q.id} type="button" onClick={() => show(q)} className={(isAnswered(q, a) ? 'on' : '') + (a.marked[q.id] ? ' flag' : '')}
            aria-label={`Câu ${q.num}${sections.length > 1 ? ` phần ${i + 1}` : ''}, ${isAnswered(q, a) ? 'đã làm' : 'chưa làm'}${a.marked[q.id] ? ', cần xem lại' : ''}`}>{q.num}</button>)}</div>
        </div>)}
        <p className="muted progress"><span>Đã làm <b>{qs.length - blank.length}/{qs.length}</b></span><progress value={qs.length - blank.length} max={qs.length || 1} aria-hidden="true" /><span>{saved === 'ok' ? 'Đã lưu bài' : saved === 'wait' ? 'Đang lưu…' : ''}</span></p>
        {saved === 'fail' && <p className="error" role="alert">Chưa lưu được bài. Đừng đóng trang, hãy giải phóng bộ nhớ trình duyệt.</p>}
      </nav>
      <main>
        {view === 'goc' ? <Original exam={exam} hideKey focus={focus} /> : <div className="paper">
          {exam.header && !a.retry && <Html html={exam.header} className="exam-header" />}
          {a.retry && <p className="muted">Làm lại {qs.length} câu chưa đúng. Không tính giờ.</p>}
          {sections.map(({ s, qs }) => <section key={s.id}>
            <SectionHead s={s} noIntro={groups.get(s.id)?.some(g => g.intro && g.long && g.qs[0] === qs[0])} />
            {s.id === heard && <Player exam={exam} plays={a.plays} onPlay={() => update(x => ({ ...x, plays: (x.plays ?? 0) + 1 }))} />}
            {groups.get(s.id)!.map(g => <PassageGroup key={g.id} g={g} a={a}>{g.qs.map(q => <article key={q.id} id={q.id} className="q">
              <QuestionView q={q} bare value={answerOf(a, q)} onChange={v => update(x => ({ ...x, answers: { ...x.answers, [q.id]: v } }))}
                photos={a.photos[q.id]} onPhotos={q.type === 'essay' ? photos(q) : undefined}
                extra={<button type="button" className={'mark' + (a.marked[q.id] ? ' on' : '')} aria-pressed={!!a.marked[q.id]} onClick={() => update(x => ({ ...x, marked: { ...x.marked, [q.id]: !x.marked[q.id] } }))}>{a.marked[q.id] ? 'Cần xem lại' : 'Đánh dấu'}</button>} />
              {photoError === q.id && <p className="error" role="alert">Không đọc được ảnh này. Hãy dùng ảnh JPG hoặc PNG.</p>}
            </article>)}</PassageGroup>)}
          </section>)}
          {exam.footer && !a.retry && <Html html={exam.footer} />}
        </div>}
      </main>
    </div>
    <dialog ref={dialog} aria-labelledby="nop">
      <h2 id="nop">Nộp bài?</h2>
      {blank.length ? <p>Còn {blank.length} câu chưa làm xong: {blank.slice(0, 12).map(q => `${sections.length > 1 ? `P${exam.sections.findIndex(s => s.questions.includes(q)) + 1}.` : ''}${q.num}`).join(', ')}{blank.length > 12 ? '…' : ''}</p> : <p>Bạn đã làm hết {qs.length} câu.</p>}
      {marked.length > 0 && <p>{marked.length} câu đang đánh dấu cần xem lại.</p>}
      <p>Nộp rồi thì không sửa được bài.</p>
      <div className="row"><button type="button" className="btn primary" onClick={submit}>Nộp bài</button><button type="button" className="btn" onClick={() => dialog.current?.close()}>Làm tiếp</button></div>
    </dialog>
  </div>;
}
