import { useEffect, useMemo, useRef, useState } from 'react';
import type { Crop, Exam, QType, Question, Section } from '../lib/types.ts';
import { getExam, saveExam, uid } from '../lib/store.ts';
import { applyKey, normalizeAnswer, readKey } from '../lib/answerKey.ts';
import { fmt, hasKey } from '../lib/grade.ts';
import { startAttempt } from '../lib/attempt.ts';
import { esc } from '../lib/rich.ts';
import { FilesProvider, Html, Missing, RichEdit, Switch, go, needsReview, pointsUnclear, usePages } from './common.tsx';
import { Original } from './Original.tsx';
import { QuestionView, SectionHead, TYPE_NAME, answerText } from './QuestionView.tsx';
import { aiEnabled, solve } from './ai.ts';
import { GRADER_URL } from '../config.ts';
import { withContext } from '../lib/passages.ts';
import { ListenSetup, listenReady } from './Listening.tsx';

export function Review({ id }: { id: string }) {
  const [exam, setExam] = useState<Exam | null | undefined>(null);
  useEffect(() => { getExam(id).then(setExam); }, [id]);
  if (exam === null) return null;
  if (!exam || exam.online) return <Missing what="đề này để soát" />;
  return <FilesProvider exam={exam}><Editor exam={exam} setExam={setExam} /></FilesProvider>;
}

const num = (s: string) => { const n = Number(s.replace(',', '.')); return s.trim() && Number.isFinite(n) && n >= 0 ? n : null; };

function Editor({ exam, setExam }: { exam: Exam; setExam: (e: Exam) => void }) {
  const [focus, setFocus] = useState<{ q: Question; n: number } | null>(null);
  const [tab, setTab] = useState<'goc' | 'web'>('web');
  const [only, setOnly] = useState(false);
  const [drawFor, setDrawFor] = useState<string | null>(null);
  const [ai, setAi] = useState(false);
  const [work, setWork] = useState('');
  const [bulk, setBulk] = useState('');
  const [note, setNote] = useState('');
  const pages = usePages();
  const latest = useRef(exam);
  useEffect(() => { aiEnabled().then(setAi); document.title = `Soát đề: ${exam.title}`; }, []);

  const update = (f: (e: Exam) => void) => {
    const e = structuredClone(latest.current);
    f(e);
    latest.current = e;
    setExam(e);
    saveExam(e).catch(() => setNote('Không lưu được thay đổi. Bộ nhớ trình duyệt có thể đã đầy.'));
  };
  const patch = (qid: string, p: Partial<Question>) => update(e => { const q = find(e, qid); if (q) Object.assign(q, p); });

  const all = exam.sections.flatMap(s => s.questions);
  const todo = all.filter(needsReview);
  const unclear = pointsUnclear(exam);
  const noKey = all.filter(q => !hasKey(q));
  const total = all.reduce((n, q) => n + q.points, 0);
  const mute = !listenReady(exam);
  const left = todo.length + unclear.length + (mute ? 1 : 0);

  const next = () => {
    const first = todo[0]?.id ?? unclear[0]?.id ?? 'phan-nghe';
    document.getElementById(first)?.scrollIntoView({ block: 'center' });
    if (todo[0]) setFocus(f => ({ q: todo[0], n: (f?.n ?? 0) + 1 }));
  };

  const runAi = async (list: Question[]) => {
    let done = 0, failed = 0;
    const queue = [...list];
    setWork(`AI đang giải 0/${list.length} câu`);
    await Promise.all([0, 1, 2].map(async () => {
      for (let q = queue.shift(); q; q = queue.shift()) {
        const target = q;
        try {
          const r = await solve(withContext(exam, target), pages);
          const answer = target.type === 'essay' ? r.answer : normalizeAnswer(target, target.type === 'tf' ? r.answer.replace(/D/g, 'Đ') : r.answer);
          if (!answer) throw new Error('Đáp án sai định dạng');
          patch(target.id, {
            answer, answerSource: 'ai', solution: `<p>${esc(r.explanation).replace(/\n+/g, '</p><p>')}</p>`,
            ...(r.confident ? {} : { flags: [...new Set([...target.flags, 'AI không chắc đáp án câu này'])], reviewed: false }),
          });
        } catch (e) { failed++; setNote(e instanceof Error ? e.message : ''); }
        setWork(`AI đang giải ${++done}/${list.length} câu`);
      }
    }));
    setWork('');
    if (!failed) setNote(`AI đã điền ${done} đáp án. Hãy kiểm tra từng câu trước khi dùng.`);
    else setNote(n => `${failed} câu AI chưa giải được. ${n}`);
  };

  const finish = async (start: boolean) => {
    update(e => { e.ready = true; });
    if (start) go(`#/lam/${await startAttempt(latest.current)}`); else go('#/');
  };

  const drawQ = drawFor ? find(exam, drawFor) : null;
  const onDraw = (c: Crop) => {
    if (drawFor) patch(drawFor, { crops: [c], display: 'image' });
    setDrawFor(null);
    setTab('web');
  };

  return <div className="review">
    <header className="bar">
      <a href="#/" className="home-link">Real Exam</a>
      <span className="grow title">Soát đề</span>
      <div className="narrow"><Switch label="Khung đang xem" value={tab} onChange={setTab} items={[['goc', 'Đề gốc'], ['web', 'Bản web']]} /></div>
      {left > 0 ? <button type="button" className="btn hl" onClick={next}>Còn {left} chỗ cần soát</button>
        : <>
          {GRADER_URL && <button type="button" className="btn" disabled={!all.length || !!work} onClick={() => { update(e => { e.ready = true; }); go(`#/dang/${exam.id}`); }}>Đăng công khai</button>}
          <button type="button" className="btn primary" disabled={!all.length || !!work} onClick={() => finish(true)}>Bắt đầu làm bài</button></>}
    </header>
    {drawQ && <div className="drawbar" role="status">Kéo chuột trên đề gốc để khoanh vùng cho {drawQ.label || `câu ${drawQ.num}`}. <button type="button" className="link" onClick={() => { setDrawFor(null); setTab('web'); }}>Thôi</button></div>}

    <div className={'split show-' + tab}>
      <section className="pane left" aria-label="Đề gốc"><Original exam={exam} focus={focus} draw={!!drawFor} onDraw={onDraw} /></section>
      <section className="pane right" aria-label="Bản web">
        <div className="meta">
          <label>Tên đề<input defaultValue={exam.title} onBlur={e => update(x => { x.title = e.target.value.trim() || x.title; })} /></label>
          <label>Thời gian (phút)<input defaultValue={exam.minutes ?? ''} inputMode="numeric" className="n" placeholder="Không" onBlur={e => update(x => { x.minutes = num(e.target.value) || null; })} /></label>
          <p>{all.length} câu, tổng {fmt(total)} điểm.{' '}
            {!exam.minutes && 'Đề không ghi thời gian nên bài sẽ không giới hạn giờ. '}
            {noKey.length > 0 && <b>{noKey.length} câu chưa có đáp án nên chưa chấm được.</b>}
          </p>
          {exam.warnings.map(w => <p key={w} className="notice">{w}</p>)}
          {(noKey.length > 0 || bulk) && <details open={noKey.length === all.length || !!bulk}>
            <summary>Nhập nhanh đáp án</summary>
            <p className="muted">Dán bảng đáp án, ví dụ “1A 2C 3B”, “1. Đ S Đ S” hoặc “1: 12,5”. Đề có nhiều phần thì ghi “PHẦN I”, “PHẦN II” trước mỗi phần.</p>
            <textarea rows={4} value={bulk} onChange={e => setBulk(e.target.value)} aria-label="Bảng đáp án" />
            <button type="button" className="btn small" disabled={!bulk.trim()} onClick={() => {
              const lines = bulk.normalize('NFC').split('\n').map(t => ({ runs: [{ t }], brk: true }));
              const read = readKey(lines).length;
              let n = 0;
              update(e => { n = applyKey(lines, e.sections, 'user'); });
              setNote(n ? `Đã điền đáp án cho ${n} câu.${read > n ? ` Còn ${read - n} đáp án không khớp câu nào, hãy kiểm tra số câu và dạng câu.` : ''}` : 'Không khớp được đáp án nào. Hãy kiểm tra lại cách ghi.');
              if (n) setBulk('');
            }}>Điền đáp án</button>
          </details>}
          {ai && noKey.length > 0 && <button type="button" className="btn small" disabled={!!work} onClick={() => runAi(noKey)}>Nhờ AI giải {noKey.length} câu thiếu đáp án</button>}
          {work && <p role="status">{work}…</p>}
          {note && <p className="notice" role="status">{note}</p>}
          {todo.length > 0 && <label className="check"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} />Chỉ hiện câu cần soát</label>}
        </div>

        {exam.sections.some(s => s.listening) && <ListenSetup exam={exam} update={update} />}
        {exam.header && !only && <div className="paper"><Html html={exam.header} className="exam-header" /></div>}
        {exam.sections.map((s, si) => {
          const shown = only && todo.length ? s.questions.filter(needsReview) : s.questions;
          if (only && todo.length && !shown.length) return null;
          return <div key={s.id} className="paper" id={s.id}>
            <SectionHead s={s} />
            <SectionTools s={s} unclear={unclear.includes(s)} update={f => update(e => f(e.sections[si]))} />
            {shown.map(q => <Card key={q.id} q={q} pdf={exam.kind === 'pdf'} ai={ai && !work} focused={focus?.q.id === q.id}
              onFocus={() => setFocus(f => ({ q, n: (f?.n ?? 0) + 1 }))} patch={p => patch(q.id, p)}
              onSolve={() => runAi([q])}
              onDraw={() => { setDrawFor(q.id); setTab('goc'); setFocus(f => ({ q, n: (f?.n ?? 0) + 1 })); }}
              onRemove={() => { if (confirm(`Xoá ${q.label || `câu ${q.num}`} khỏi bản web?`)) update(e => { const x = e.sections[si]; x.questions = x.questions.filter(k => k.id !== q.id); }); }}
              onAdd={() => update(e => { const x = e.sections[si], i = x.questions.findIndex(k => k.id === q.id); x.questions.splice(i + 1, 0, blank(x, q.num + 1)); })} />)}
            {!s.questions.length && <button type="button" className="btn small" onClick={() => update(e => { e.sections[si].questions.push(blank(e.sections[si], 1)); })}>Thêm câu đầu tiên</button>}
          </div>;
        })}
        {!exam.sections.length && <button type="button" className="btn" onClick={() => update(e => { const s: Section = { id: uid(), title: '', intro: '', type: 'mcq', questions: [], tfScale: [0.1, 0.25, 0.5, 1] }; s.questions.push(blank(s, 1)); e.sections.push(s); })}>Thêm câu đầu tiên</button>}
        {exam.footer && <div className="paper"><Html html={exam.footer} /></div>}

        <div className="finish">
          {left > 0 ? <>
            <p>Còn {left} chỗ cần soát trước khi làm bài.</p>
            <button type="button" className="btn hl" onClick={next}>Tới chỗ tiếp theo</button>
            <button type="button" className="link" onClick={() => { if (confirm(`Bạn đã so ${left} chỗ này với đề gốc và chấp nhận tất cả?`)) update(e => { if (!listenReady(e)) e.listen = { mode: 'out', plays: null }; for (const s of e.sections) { s.pointsOk = true; for (const q of s.questions) q.reviewed = true; } }); }}>Tôi đã so với đề gốc, chấp nhận tất cả</button>
          </> : <>
            <button type="button" className="btn primary" disabled={!all.length || !!work} onClick={() => finish(true)}>Bắt đầu làm bài</button>
            <button type="button" className="btn" disabled={!all.length} onClick={() => finish(false)}>Lưu, làm sau</button>
          </>}
        </div>
      </section>
    </div>
  </div>;
}

const find = (e: Exam, id: string) => e.sections.flatMap(s => s.questions).find(q => q.id === id);

const optionsFor = (t: QType, old: Question['options'] = []) =>
  t === 'mcq' ? ['A', 'B', 'C', 'D'].map((key, i) => ({ key, html: old[i]?.html ?? '' }))
    : t === 'tf' ? ['a', 'b', 'c', 'd'].map((key, i) => ({ key, html: old[i]?.html ?? '' })) : [];

function blank(s: Section, n: number): Question {
  const type = s.type ?? 'mcq';
  return {
    id: uid(), num: n, label: `Câu ${n}.`, type, stem: '', options: optionsFor(type), display: 'text',
    points: s.questions[0]?.points ?? 0.25, pointsFromFile: true, answer: '', flags: ['Câu thêm bằng tay, hãy nhập nội dung theo đề'], reviewed: false,
  };
}

function SectionTools({ s, unclear, update }: { s: Section; unclear: boolean; update: (f: (s: Section) => void) => void }) {
  if (!s.questions.length) return null;
  const same = s.questions.every(q => q.points === s.questions[0].points);
  const tf = s.questions.find(q => q.type === 'tf');
  return <div className={'sectools' + (unclear ? ' warn' : '')}>
    {unclear && <p>Đề không ghi rõ điểm phần này. Web đang để tạm, hãy sửa lại hoặc giữ nguyên.</p>}
    <label>Điểm mỗi câu<input key={same ? s.questions[0].points : 'x'} className="n" inputMode="decimal" defaultValue={same ? fmt(s.questions[0].points) : ''} placeholder="Khác nhau"
      onBlur={e => { const n = num(e.target.value); if (n !== null && (!same || n !== s.questions[0].points)) update(x => { x.pointsOk = true; x.questions.forEach(q => { q.points = n; }); }); }} /></label>
    {s.questions.some(q => q.en) && <label className="check"><input type="checkbox" checked={!!s.listening} onChange={e => update(x => { x.listening = e.target.checked || undefined; })} />Phần nghe</label>}
    {tf && <fieldset><legend>Điểm khi đúng 1, 2, 3, 4 ý</legend>
      {s.tfScale.map((r, i) => <input key={`${i}:${r}:${tf.points}`} className="n" inputMode="decimal" aria-label={`Đúng ${i + 1} ý`} defaultValue={fmt(r * tf.points)}
        onBlur={e => { const n = num(e.target.value); if (n !== null && tf.points && fmt(n) !== fmt(r * tf.points)) update(x => { x.tfScale[i] = n / tf.points; }); }} />)}
    </fieldset>}
    {unclear && <button type="button" className="btn small" onClick={() => update(x => { x.pointsOk = true; })}>Giữ mức này</button>}
  </div>;
}

function Card({ q, pdf, ai, focused, onFocus, patch, onSolve, onDraw, onRemove, onAdd }: {
  q: Question; pdf: boolean; ai: boolean; focused: boolean; onFocus: () => void; patch: (p: Partial<Question>) => void;
  onSolve: () => void; onDraw: () => void; onRemove: () => void; onAdd: () => void;
}) {
  const [open, setOpen] = useState(false);
  const warn = needsReview(q);
  const key = hasKey(q);
  const view = useMemo(() => <QuestionView q={q} value={q.type === 'essay' ? '' : q.answer} />, [q]);
  return <article id={q.id} className={'q card' + (warn ? ' warn' : '') + (focused ? ' focused' : '')}>
    {warn && <div className="why"><ul>{q.flags.map(f => <li key={f}>{f}</li>)}</ul><button type="button" className="btn small" onClick={() => patch({ reviewed: true })}>Đã soát, đúng</button></div>}
    {view}
    <p className="key">
      {q.type === 'essay' ? (q.answer ? <>Đáp án và thang điểm: <span className="pre">{q.answer}</span></> : 'Chưa có đáp án, người chấm tự cho điểm.')
        : key ? <>Đáp án: <b>{answerText(q)}</b></> : <b className="bad">Chưa có đáp án</b>}
      {q.answer && q.answerSource === 'ai' && <span className="aitag">Đáp án AI, cần kiểm tra <button type="button" className="link" onClick={() => patch({ answerSource: 'user' })}>Đã kiểm tra, đúng</button></span>}
    </p>
    <div className="row tools">
      <button type="button" className="link" onClick={onFocus}>Xem trong đề gốc</button>
      <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Đóng phần sửa' : 'Sửa câu này'}</button>
      {ai && !key && <button type="button" className="link" onClick={onSolve}>AI giải</button>}
    </div>
    {open && <div className="editor">
      <div className="row">
        <label>Dạng câu<select value={q.type} onChange={e => { const t = e.target.value as QType; patch({ type: t, options: optionsFor(t, q.options), answer: '', answerSource: undefined }); }}>
          {Object.entries(TYPE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Điểm<input key={q.points} className="n" inputMode="decimal" defaultValue={fmt(q.points)} onBlur={e => { const n = num(e.target.value); if (n !== null && n !== q.points) patch({ points: n, pointsFromFile: true }); }} /></label>
        <label>Nhãn câu<input defaultValue={q.label} onBlur={e => { const l = e.target.value.trim(); patch({ label: l, num: Number(/\d+/.exec(l)?.[0] ?? q.num) }); }} /></label>
      </div>
      {pdf && <div className="row">
        {!!q.crops?.length && <Switch label="Cách hiển thị" value={q.display} onChange={display => patch({ display })} items={[['image', 'Ảnh cắt từ đề'], ['text', 'Chữ máy đọc']]} />}
        <button type="button" className="btn small" onClick={onDraw}>Khoanh lại vùng trong đề gốc</button>
      </div>}
      {q.context && <div className="fld"><span>Ngữ liệu trước câu</span><RichEdit html={q.context} label="Ngữ liệu" onSave={context => patch({ context })} /></div>}
      <div className="fld"><span>Nội dung câu</span><RichEdit html={q.stem} label="Nội dung câu" onSave={stem => patch({ stem })} /></div>
      {q.options.map((o, i) => <div className="fld opt" key={o.key}><span>{o.key}</span>
        <RichEdit html={o.html} label={`Phương án ${o.key}`} onSave={html => patch({ options: q.options.map((x, k) => (k === i ? { ...x, html } : x)) })} />
        {q.options.length > 2 && i === q.options.length - 1 && <button type="button" className="link" onClick={() => patch({ options: q.options.slice(0, -1), answer: q.type === 'mcq' && q.answer !== o.key ? q.answer : '' })}>Bỏ</button>}
      </div>)}
      <AnswerEdit q={q} patch={patch} />
      <div className="row"><button type="button" className="link" onClick={onAdd}>Thêm câu bên dưới</button><button type="button" className="link bad" onClick={onRemove}>Xoá câu</button></div>
    </div>}
  </article>;
}

function AnswerEdit({ q, patch }: { q: Question; patch: (p: Partial<Question>) => void }) {
  const set = (answer: string) => patch({ answer, answerSource: answer ? 'user' : undefined });
  if (q.type === 'mcq') return <div className="fld"><span>Đáp án đúng</span><Switch label="Đáp án đúng" value={q.answer} onChange={set} items={q.options.map(o => [o.key, o.key])} /></div>;
  if (q.type === 'tf') return <div className="fld"><span>Đáp án từng ý</span><div className="row">{q.options.map((o, i) => <div key={o.key} className="row">{o.key})
    <Switch label={`Ý ${o.key}`} value={q.answer[i] ?? ''} onChange={v => set(q.options.map((_, k) => (k === i ? v : q.answer[k] ?? '?')).join(''))} items={[['D', 'Đúng'], ['S', 'Sai']]} /></div>)}</div></div>;
  if (q.type === 'short') return <label>{q.en ? 'Đáp án đúng' : 'Đáp số đúng'}<input key={q.answer} defaultValue={q.answer} onBlur={e => { if (e.target.value !== q.answer) set(e.target.value.trim()); }} /><small className="muted">Nhiều cách ghi đều đúng thì ngăn bằng dấu chấm phẩy.</small>
    {q.en && <span className="check"><input type="checkbox" aria-label="Có thể có cách đúng khác" checked={!!q.open} onChange={e => patch({ open: e.target.checked || undefined })} />Khác đáp án thì chờ người hoặc AI chấm</span>}</label>;
  return <label>Đáp án và thang điểm<textarea key={q.answer} rows={5} defaultValue={q.answer} onBlur={e => { if (e.target.value !== q.answer) { set(e.target.value.trim()); patch({ solution: undefined }); } }} /></label>;
}
