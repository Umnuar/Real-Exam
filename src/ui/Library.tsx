import { useEffect, useState } from 'react';
import { startAttempt } from '../lib/attempt.ts';
import { fmt, hasKey, summarize } from '../lib/grade.ts';
import { type Entry, canPublish, checkPublishCode, examLink, fetchExam, listOnline, publishCode, setPublishCode, unpublish, upload } from '../lib/online.ts';
import { packExam } from '../lib/share.ts';
import { getExam, listAttempts, saveExam } from '../lib/store.ts';
import type { Attempt, Exam } from '../lib/types.ts';
import { Missing, go } from './common.tsx';

const date = (t: number) => new Date(t).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const about = (o: Entry) => `${o.count} câu, ${fmt(o.points)} điểm${o.minutes ? `, ${o.minutes} phút` : ''}`;
const why = (e: unknown) => (e instanceof Error && /[à-ỹ]/i.test(e.message) ? e.message : 'Có lỗi xảy ra. Hãy thử lại.');

export function Tries({ exam, attempts }: { exam: Exam; attempts: Attempt[] }) {
  const done = attempts.filter(a => a.submittedAt);
  return done.length > 0 && <ul className="tries">{done.map(a => {
    const r = summarize(exam, a);
    return <li key={a.id}><a href={`#/ket-qua/${a.id}`}>{date(a.submittedAt!)}</a> <b>{fmt(r.score)}/{fmt(r.max)}</b> <span className="muted">{[a.by, a.retry && 'làm lại câu sai', r.pending > 0 && 'còn tự luận chờ chấm'].filter(Boolean).join(', ')}</span></li>;
  })}</ul>;
}

export function PublicList({ list, exams, attempts, reload }: { list: Entry[] | null; exams: Exam[]; attempts: Attempt[]; reload: () => void }) {
  const [error, setError] = useState('');
  if (!list) return <p className="muted">Chưa tải được danh sách đề công khai.</p>;
  if (!list.length) return null;
  const code = publishCode();
  return <section><h2>Đề công khai</h2>
    {error && <p className="error" role="alert">{error}</p>}
    <ul className="exams">{list.map(o => {
      const e = exams.find(x => x.id === o.id), mine = attempts.filter(a => a.examId === o.id), open = mine.find(a => !a.submittedAt);
      return <li key={o.id}>
        <div className="exam">
          <div><b>{o.title}</b><span className="muted">{about(o)}</span></div>
          <div className="row">
            {open ? <a className="btn primary small" href={`#/lam/${open.id}`}>Làm tiếp</a> : <a className="btn primary small" href={`#/de/${o.id}`}>Vào làm</a>}
            <CopyLink id={o.id} />
            {code && <button type="button" className="link" onClick={async () => {
              if (!confirm(`Gỡ “${o.title}” khỏi danh sách công khai? Người đã tải đề về máy vẫn giữ bản của họ.`)) return;
              try { await unpublish(o.id, code); const x = await getExam(o.id); if (x?.published) await saveExam({ ...x, published: undefined }); setError(''); reload(); }
              catch (x) { setError(why(x)); }
            }}>Gỡ</button>}
          </div>
        </div>
        {e?.online && <Tries exam={e} attempts={mine} />}
      </li>;
    })}</ul>
  </section>;
}

function CopyLink({ id }: { id: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" className="btn small" onClick={async () => {
    try { await navigator.clipboard.writeText(examLink(id)); setOk(true); setTimeout(() => setOk(false), 2000); }
    catch { prompt('Chép link này:', examLink(id)); }
  }}>{ok ? 'Đã chép' : 'Chép link'}</button>;
}

/** Trang mở từ link: xem thông tin trước, bấm bắt đầu mới tính giờ. */
export function Public({ id }: { id: string }) {
  const [o, setO] = useState<Entry | null>(null);
  const [exam, setExam] = useState<Exam | null>(null);
  const [mine, setMine] = useState<Attempt[]>([]);
  const [ratio, setRatio] = useState(0);
  const [error, setError] = useState('');
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    (async () => {
      setError('');
      setMine((await listAttempts()).filter(a => a.examId === id));
      const have = await getExam(id);
      const list = await listOnline().catch(e => { if (have) return null; throw e; });
      const entry = list?.find(x => x.id === id);
      // Mất mạng hoặc đề đã gỡ thì vẫn làm được bản đã có trên máy.
      if (!entry && !have) throw new Error('Đề này không còn trên web.');
      if (live && entry) { setO(entry); document.title = entry.title; }
      const e = entry ? await fetchExam(entry, r => live && setRatio(r)) : have!;
      if (live) { setExam(e); document.title = e.title; }
    })().catch(e => live && setError(why(e)));
    return () => { live = false; };
  }, [id, turn]);
  const open = mine.find(a => !a.submittedAt);
  return <main className="page public">
    <p><a href="#/" className="home-link">Real Exam</a></p>
    <h1>{o?.title ?? exam?.title ?? 'Đề công khai'}</h1>
    {o && <p className="lead">{about(o)}</p>}
    {error ? <><p className="error" role="alert">{error}</p><p className="row"><button type="button" className="btn" onClick={() => setTurn(turn + 1)}>Thử lại</button><a className="btn" href="#/">Về trang đầu</a></p></>
      : !exam ? <div role="status"><p>Đang tải đề…</p><progress value={ratio} max={1} /></div>
        : <>
          <p>{exam.minutes ? `Bấm bắt đầu là tính giờ, hết ${exam.minutes} phút bài tự nộp. ` : 'Đề này không giới hạn giờ. '}Bài làm và điểm chỉ lưu trên trình duyệt của bạn.</p>
          <p className="row">{open ? <a className="btn primary" href={`#/lam/${open.id}`}>Làm tiếp</a>
            : <button type="button" className="btn primary" onClick={async () => { try { go(`#/lam/${await startAttempt(exam)}`); } catch (e) { setError(why(e)); } }}>Bắt đầu làm bài</button>}
            <a className="btn" href="#/">Về trang đầu</a></p>
          {mine.some(a => a.submittedAt) && <><h2>Điểm của bạn</h2><Tries exam={exam} attempts={mine} /></>}
        </>}
  </main>;
}

/** Đăng một đề đã soát lên kho công khai. */
export function Publish({ id }: { id: string }) {
  const [exam, setExam] = useState<Exam | null | undefined>(null);
  const [ready, setReady] = useState<boolean | null>(null);
  const [code, setCode] = useState(publishCode);
  const [work, setWork] = useState<{ msg: string; ratio?: number } | null>(null);
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState(false);
  useEffect(() => { document.title = 'Đăng đề'; getExam(id).then(setExam); canPublish().then(setReady); }, [id]);
  if (exam === null) return null;
  if (!exam || exam.online) return <Missing what="đề này để đăng" />;
  if (!exam.ready) return <main className="page"><h1>Đề chưa soát xong</h1><p>Hãy soát hết các chỗ tô vàng rồi mới đăng.</p><p><a className="btn primary" href={`#/soat/${id}`}>Soát đề</a></p></main>;
  const noKey = exam.sections.flatMap(s => s.questions).filter(q => !hasKey(q)).length;

  const send = async () => {
    setError(''); setFresh(false);
    try {
      setWork({ msg: 'Đang kiểm tra mã' });
      await checkPublishCode(code.trim());
      setPublishCode(code.trim());
      setWork({ msg: 'Đang gói đề' });
      const blob = await packExam(exam);
      if (blob.size > 80 * 1024 * 1024) throw new Error('Đề nặng quá 80 MB. Hãy dùng file nghe nhẹ hơn.');
      setWork({ msg: 'Đang tải lên', ratio: 0 });
      const at = await upload(exam, blob, code.trim(), ratio => setWork({ msg: 'Đang tải lên', ratio }));
      const e = { ...exam, published: at };
      await saveExam(e);
      setExam(e); setFresh(true);
    } catch (e) { setError(why(e)); } finally { setWork(null); }
  };

  return <main className="page public">
    <p><a href="#/" className="home-link">Real Exam</a></p>
    <h1>Đăng công khai</h1>
    <p className="lead">{exam.title}</p>
    {exam.published && <div className="notice"><p><b>{fresh ? 'Đã đăng xong.' : `Đã đăng lúc ${date(exam.published)}.`}</b> Ai có link này đều làm được:</p>
      <p><a href={examLink(id)}>{examLink(id)}</a></p><p><CopyLink id={id} /></p></div>}
    <p>Đề, file gốc{exam.listen?.mode === 'audio' ? ', file nghe' : ''} và đáp án sẽ lên mạng. Đáp án chỉ hiện sau khi nộp bài, nhưng người rành máy tính vẫn tìm ra được. Đừng đăng đề đang dùng để thi thật.</p>
    {noKey > 0 && <p className="notice">{noKey} câu chưa có đáp án nên người làm sẽ không có điểm các câu đó. <a href={`#/soat/${id}`}>Nhập đáp án</a></p>}
    {ready === false ? <p className="notice">Máy chủ chưa bật đăng đề. Vào Cloudflare, mở Worker real-exam, phần Settings, Variables and Secrets, thêm Secret tên <b>PUBLISH_CODE</b> (ít nhất 6 ký tự, khác mã lớp) rồi tải lại trang này.</p>
      : <form onSubmit={e => { e.preventDefault(); send(); }}>
        <label>Mã đăng đề<input type="password" autoComplete="off" value={code} onChange={e => setCode(e.target.value)} /></label>
        <p className="row"><button className="btn primary" disabled={!code.trim() || !!work || ready === null}>{exam.published ? 'Đăng lại bản mới' : 'Đăng đề này'}</button><a className="btn" href="#/">Về trang đầu</a></p>
      </form>}
    {work && <div role="status"><p>{work.msg}…</p><progress value={work.ratio} max={1} /></div>}
    {error && <p className="error" role="alert">{error}</p>}
  </main>;
}
