import { useEffect, useRef, useState } from 'react';
import type { Attempt, Exam, Question } from '../lib/types.ts';
import { getAttempt, getExam, saveAttempt } from '../lib/store.ts';
import { type Mark, fmt, summarize } from '../lib/grade.ts';
import { startAttempt } from '../lib/attempt.ts';
import { FilesProvider, Html, Missing, Switch, go, usePages } from './common.tsx';
import { Original } from './Original.tsx';
import { QuestionView, SectionHead, answerOf, answerText } from './QuestionView.tsx';
import { packAttempt } from '../lib/share.ts';
import { GRADER_URL } from '../config.ts';
import { byHand, isAnswered } from '../lib/grade.ts';
import { groupsOf, withContext } from '../lib/passages.ts';
import { PassageGroup } from './Passage.tsx';
import { Player } from './Listening.tsx';
import { WrongCode, aiEnabled, autoGrade, checkCode, classCode, graderReady, setClassCode, suggestGrade } from './ai.ts';

export function Result({ id }: { id: string }) {
  const [data, setData] = useState<{ a: Attempt; e: Exam } | null | undefined>(null);
  useEffect(() => {
    (async () => {
      const a = await getAttempt(id), e = a && await getExam(a.examId);
      if (a && !a.submittedAt) return go(`#/lam/${id}`);
      setData(a && e ? { a, e } : undefined);
    })();
  }, [id]);
  if (data === null) return null;
  if (!data) return <Missing what="kết quả này" />;
  return <FilesProvider exam={data.e}><Sheet exam={data.e} initial={data.a} /></FilesProvider>;
}

const LABEL: Record<Mark['status'], string> = { correct: 'Đúng', partial: 'Đúng một phần', wrong: 'Sai', blank: 'Bỏ trống', nokey: 'Chưa có đáp án', pending: 'Chờ chấm' };
const isMiss = (m: Mark) => m.status === 'wrong' || m.status === 'partial' || m.status === 'blank';

function Sheet({ exam, initial }: { exam: Exam; initial: Attempt }) {
  const [a, setA] = useState(initial);
  const [view, setView] = useState<'goc' | 'lam'>('lam');
  const [filter, setFilter] = useState<'all' | 'miss'>('all');
  const [ai, setAi] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef(initial);
  useEffect(() => { document.title = `Kết quả: ${exam.title}`; aiEnabled().then(setAi); }, []);
  const update = (f: (a: Attempt) => Attempt) => {
    latest.current = f(latest.current);
    setA(latest.current);
    saveAttempt(latest.current).then(() => setFailed(false), () => setFailed(true));
  };
  const r = summarize(exam, a);
  const miss = r.rows.filter(x => isMiss(x.mark));
  const wide = exam.sections.some(s => groupsOf(s).some(g => g.long));
  const used = Math.max(1, Math.round((a.submittedAt! - a.startedAt) / 60000));

  return <div className="take">
    <header className="bar">
      <a href="#/" className="home-link">Real Exam</a>
      <span className="grow title">{exam.title}</span>
      <Switch label="Kiểu xem" value={view} onChange={setView} items={[['goc', 'Đề gốc'], ['lam', 'Bài đã làm']]} />
    </header>
    <div className={'desk' + (wide ? ' wide' : '')}>
      <aside className="score">
        <p className="big">{fmt(r.score)}<small>/{fmt(r.max)}</small></p>
        <progress value={r.score} max={r.max || 1} aria-hidden="true" />
        {a.by && <p><b>{a.by}</b></p>}
        <p className="muted">Làm trong {used} phút</p>
        {r.pending > 0 && <p className="hlt">Chưa gồm {fmt(r.pending)} điểm tự luận chờ chấm.</p>}
        {r.tempCount > 0 && <p className="hlt">Gồm {fmt(r.temp)} điểm tự luận do AI chấm tạm, người chấm có thể sửa.</p>}
        {GRADER_URL && !a.by && <AutoGrade todo={r.rows.filter(x => byHand(x.q) && x.mark.status === 'pending' && isAnswered(x.q, a)).map(x => withContext(exam, x.q))} a={a} update={update} />}
        {r.nokey > 0 && <p className="hlt">{fmt(r.nokey)} điểm chưa chấm được vì thiếu đáp án. {!exam.online && <a href={`#/soat/${exam.id}`}>Nhập đáp án</a>}</p>}
        {r.byAi > 0 && <p className="hlt">{fmt(r.byAi)} điểm chấm theo đáp án AI chưa kiểm tra.</p>}
        {failed && <p className="error" role="alert">Chưa lưu được điểm vừa chấm.</p>}
        <table><thead><tr><th>Phần</th><th>Đúng</th><th>Điểm</th></tr></thead><tbody>
          {r.sections.map(x => <tr key={x.section.id}><td>{exam.sections.indexOf(x.section) + 1}</td><td>{x.rows.filter(k => k.mark.status === 'correct').length}/{x.rows.length}</td><td>{fmt(x.score)}/{fmt(x.max)}</td></tr>)}
        </tbody></table>
        {miss.length > 0 ? <>
          <h3>{miss.length} câu chưa đúng</h3>
          {r.sections.filter(x => x.rows.some(k => isMiss(k.mark))).map(x => <div key={x.section.id}>
            {r.sections.length > 1 && <h4>Phần {exam.sections.indexOf(x.section) + 1}</h4>}
            <div className="nums">{x.rows.filter(k => isMiss(k.mark)).map(k => <button key={k.q.id} type="button" className="miss" aria-label={`Câu ${k.q.num}, ${LABEL[k.mark.status]}`} onClick={() => { setView('lam'); setTimeout(() => document.getElementById(k.q.id)?.scrollIntoView({ block: 'start' })); }}>{k.q.num}</button>)}</div>
          </div>)}
          <button type="button" className="btn primary" onClick={async () => go(`#/lam/${await startAttempt(exam, miss.map(x => x.q.id))}`)}>Làm lại câu sai</button>
        </> : r.pending === 0 && r.nokey === 0 && <p>Bạn làm đúng hết.</p>}
        {!a.by && <button type="button" className="btn small" onClick={async () => {
          const by = prompt('Tên người làm bài:')?.trim();
          if (!by) return;
          const url = URL.createObjectURL(await packAttempt(exam, a, by));
          Object.assign(document.createElement('a'), { href: url, download: `${by} - ${exam.title}`.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 100) + '.realexam' }).click();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        }}>Gửi bài để chấm</button>}
      </aside>
      <main>
        {view === 'goc' ? <Original exam={exam} /> : <div className="paper">
          {miss.length > 0 && <Switch label="Lọc câu" value={filter} onChange={setFilter} items={[['all', 'Tất cả'], ['miss', 'Câu chưa đúng']]} />}
          {r.sections.map(x => {
            const rows = filter === 'miss' ? x.rows.filter(k => isMiss(k.mark)) : x.rows;
            return !!rows.length && <section key={x.section.id}>
              <SectionHead s={x.section} noIntro={groupsOf(x.section).some(g => g.intro && g.long && g.qs.includes(rows[0].q))} />
              {x.section.listening && x === r.sections.find(k => k.section.listening) && <><Player exam={exam} />{exam.script && <details><summary>Lời bài nghe</summary><p className="pre">{exam.script}</p></details>}</>}
              {groupsOf(x.section).map(g => ({ ...g, qs: g.qs.filter(q => rows.some(k => k.q === q)) })).filter(g => g.qs.length).map(g => <PassageGroup key={g.id} g={g} a={a}>{rows.filter(k => g.qs.includes(k.q)).map(({ q, mark }) => <article key={q.id} id={q.id} className="q">
                <QuestionView q={q} bare value={answerOf(a, q)} mark={mark} photos={a.photos[q.id]}
                  extra={<span className={'verdict ' + mark.status}>{LABEL[mark.status]}{mark.score !== null && `, ${fmt(mark.score)} điểm`}{mark.temp && ' (AI chấm tạm)'}</span>} />
                {q.type !== 'essay' && q.answer && mark.status !== 'nokey' && <p className="key">Đáp án: <b>{answerText(q)}</b>{q.answerSource === 'ai' && <span className="aitag">Đáp án AI, cần kiểm tra</span>}</p>}
                {q.type === 'essay' || byHand(q) && (mark.status === 'pending' || a.manual[q.id] !== undefined || a.ai[q.id]) ? <Grade q={withContext(exam, q)} a={a} ai={ai} update={update} />
                  : q.solution && <details><summary>Lời giải</summary><Html html={q.solution} /></details>}
              </article>)}</PassageGroup>)}
            </section>;
          })}
        </div>}
      </main>
    </div>
  </div>;
}

/** Chấm tạm phần tự luận ngay sau khi nộp, qua máy chủ giữ khoá API. */
function AutoGrade({ todo, a, update }: { todo: Question[]; a: Attempt; update: (f: (a: Attempt) => Attempt) => void }) {
  const pages = usePages();
  const [code, setCode] = useState(classCode());
  const [ask, setAsk] = useState(!code);
  const [ready, setReady] = useState(false);
  const [left, setLeft] = useState(0);
  const [error, setError] = useState('');
  const started = useRef(false);
  const any = todo.length > 0;
  useEffect(() => { if (any) graderReady().then(setReady); }, [any]);
  const run = async () => {
    setError(''); setLeft(todo.length);
    const errors = await Promise.all(todo.map(async q => {
      try {
        const s = await autoGrade(q, pages, a.answers[q.id] ?? '', a.photos[q.id] ?? []);
        update(x => ({ ...x, ai: { ...x.ai, [q.id]: { ...s, auto: true } } }));
      } catch (e) { return e; } finally { setLeft(n => n - 1); }
    }));
    const e = errors.find(Boolean);
    if (e instanceof WrongCode) { setClassCode(''); setAsk(true); }
    if (e) setError(e instanceof Error ? e.message : 'Không chấm được bằng AI.');
  };
  useEffect(() => {
    if (started.current || !ready || ask || !pages || !todo.length) return;
    started.current = true;
    run();
  }, [pages, ask, ready]);
  if (!todo.length || !ready) return null;
  if (left > 0) return <p role="status">AI đang chấm {todo.length} câu tự luận…</p>;
  if (ask) return <form className="code" onSubmit={async e => {
    e.preventDefault();
    if (!code.trim()) return;
    setClassCode(code.trim()); setError('');
    try { await checkCode(); started.current = false; setAsk(false); }
    catch (x) { setClassCode(''); setError(x instanceof Error ? x.message : 'Không kiểm tra được mã lớp.'); }
  }}>
    <label>Mã lớp để AI chấm tự luận<input value={code} autoComplete="off" onChange={e => setCode(e.target.value)} /></label>
    <button className="btn small">Chấm tự luận</button>
    {error && <p className="error" role="alert">{error}</p>}
  </form>;
  return error ? <><p className="error" role="alert">{error}</p><button type="button" className="btn small" onClick={run}>Chấm lại</button></> : null;
}

function Grade({ q, a, ai, update }: { q: Question; a: Attempt; ai: boolean; update: (f: (a: Attempt) => Attempt) => void }) {
  const pages = usePages();
  const given = a.manual[q.id];
  const sug = a.ai[q.id];
  const [v, setV] = useState(given === undefined ? '' : fmt(given));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = (n: number) => { setError(''); setV(fmt(n)); update(x => ({ ...x, manual: { ...x.manual, [q.id]: n } })); };
  const work = a.answers[q.id] ?? '', photos = a.photos[q.id] ?? [];
  return <div className="grade">
    {q.answer ? q.type === 'essay' && <details open><summary>Đáp án và thang điểm</summary>{q.solution ? <Html html={q.solution} /> : <p className="pre">{q.answer}</p>}{q.answerSource === 'ai' && <p><span className="aitag">Đáp án AI, cần kiểm tra</span></p>}</details>
      : <p className="muted">Đề không kèm đáp án cho câu này.</p>}
    {sug && <div className="suggest"><p><b>AI {sug.auto && given === undefined ? 'chấm tạm' : 'gợi ý'} {fmt(sug.score)}/{fmt(q.points)} điểm.</b> Người chấm quyết định.</p><p className="pre">{sug.feedback}</p><button type="button" className="btn small" onClick={() => save(sug.score)}>Dùng điểm này</button></div>}
    <form className="row" onSubmit={e => {
      e.preventDefault();
      const n = Number(v.replace(',', '.'));
      if (!v.trim() || !Number.isFinite(n) || n < 0 || n > q.points) return setError(`Nhập điểm từ 0 đến ${fmt(q.points)}.`);
      save(n);
    }}>
      <label>Điểm người chấm<input className="n" inputMode="decimal" value={v} onChange={e => setV(e.target.value)} /></label><span>/{fmt(q.points)}</span>
      <button className="btn small">{given === undefined ? 'Chốt điểm' : 'Sửa điểm'}</button>
      {ai && (work || photos.length > 0) && <button type="button" className="btn small" disabled={busy} onClick={async () => {
        setBusy(true); setError('');
        try { const s = await suggestGrade(q, pages, work, photos); update(x => ({ ...x, ai: { ...x.ai, [q.id]: s } })); }
        catch (e) { setError(e instanceof Error ? e.message : 'Không gọi được AI.'); }
        setBusy(false);
      }}>{busy ? 'AI đang đọc bài…' : sug ? 'Gợi ý lại' : 'AI gợi ý điểm'}</button>}
      {!ai && (work || photos.length > 0) && <a href="#/ai">Bật AI gợi ý điểm</a>}
    </form>
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}
