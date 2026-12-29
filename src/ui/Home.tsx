import { useEffect, useRef, useState } from 'react';
import { importFile } from '../lib/importFile.ts';
import { listAttempts, listExams, removeExam } from '../lib/store.ts';
import { startAttempt } from '../lib/attempt.ts';
import type { Attempt, Exam } from '../lib/types.ts';
import { openAttempt } from '../lib/share.ts';
import { type Entry, listOnline } from '../lib/online.ts';
import { GRADER_URL } from '../config.ts';
import { PublicList, Tries } from './Library.tsx';
import { go } from './common.tsx';


export function Home() {
  const [exams, setExams] = useState<Exam[] | null>(null);
  const [online, setOnline] = useState<Entry[] | null>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [busy, setBusy] = useState<{ msg: string; ratio: number } | null>(null);
  const [error, setError] = useState('');
  const [split, setSplit] = useState<{ n: number; name: string } | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const refresh = () => Promise.all([listExams().then(setExams), listAttempts().then(setAttempts)]).catch(() => setError('Trình duyệt không cho lưu dữ liệu. Hãy tắt chế độ ẩn danh rồi thử lại.'));
  const load = () => { if (GRADER_URL) listOnline().then(setOnline, () => setOnline(null)); };
  useEffect(() => { document.title = 'Real Exam'; refresh(); load(); }, []);
  // Đề lấy từ kho công khai hiện ở mục riêng; đề đã bị gỡ thì vẫn giữ ở đây cùng điểm.
  const mineOnly = exams?.filter(e => !e.online || !online?.some(o => o.id === e.id));

  const take = async (f?: File | null) => {
    if (!f || busy) return;
    setError('');
    setSplit(null);
    setBusy({ msg: 'Đang mở file', ratio: 0 });
    try {
      if (/\.realexam$/i.test(f.name)) return go(`#/ket-qua/${await openAttempt(f)}`);
      const list = await importFile(f, (msg, ratio) => setBusy({ msg, ratio }));
      if (list.length === 1) return go(`#/soat/${list[0].id}`);
      await refresh();
      setSplit({ n: list.length, name: f.name });
      document.getElementById('de-cua-toi')?.scrollIntoView();
    } catch (e) {
      console.error(e);
      setError(e instanceof Error && /[à-ỹ]/i.test(e.message) ? e.message : 'Không đọc được file này. Hãy thử file khác.');
    } finally { setBusy(null); }
  };
  const sample = async (ext: string, mon = 'toan') => {
    const r = await fetch(`${import.meta.env.BASE_URL}samples/de-mau-${mon}.${ext}`);
    await take(new File([await r.blob()], `de-mau-toan.${ext}`));
  };

  return <main className="home">
    <div className="hero"><div className="wrap">
    <div className="intro">
      <p className="brand">Real Exam</p>
      <h1>Làm đề của bạn ngay trên web, đúng như bản giấy</h1>
      <p className="lead">Tải đề PDF hoặc Word lên. Câu hỏi, thứ tự, công thức, hình vẽ và điểm giữ nguyên như đề. Nộp xong có điểm và làm lại được câu sai.</p>
    </div>
    <div className={'drop' + (over ? ' over' : '')} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}>
      {busy ? <div role="status"><p>{busy.msg}…</p><progress value={busy.ratio} max={1} /></div> : <>
        <p className="droptitle">Kéo thả file đề vào đây</p>
        <button type="button" className="btn primary" onClick={() => input.current?.click()}>Chọn file PDF hoặc Word</button>
        <p className="muted">Chưa có đề? Thử <button type="button" className="link" onClick={() => sample('docx')}>đề mẫu Word</button>, <button type="button" className="link" onClick={() => sample('pdf')}>đề mẫu PDF</button> hoặc <button type="button" className="link" onClick={() => sample('docx', 'tieng-anh')}>đề tiếng Anh</button></p>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      <input ref={input} type="file" accept=".pdf,.docx,.doc,.realexam" hidden onChange={e => { take(e.target.files?.[0]); e.target.value = ''; }} />
    </div>

    </div></div>
    <div className="wrap body">
    <PublicList list={online} exams={exams ?? []} attempts={attempts} reload={() => { refresh(); load(); }} />
    {!!mineOnly?.length && <section id="de-cua-toi"><h2>Đề trên máy này</h2>
      {split && <p className="notice" role="status">File {split.name} có {split.n} đề, web đã tách thành {split.n} đề riêng. Hãy soát từng đề trước khi làm.</p>}
      <ul className="exams">{mineOnly.map(e => {
        const mine = attempts.filter(a => a.examId === e.id);
        const open = mine.find(a => !a.submittedAt);
        const n = e.sections.reduce((k, s) => k + s.questions.length, 0);
        return <li key={e.id}>
          <div className="exam">
            <div><b>{e.title}</b><span className="muted">{n} câu{e.minutes ? `, ${e.minutes} phút` : ''} · {e.fileName}</span></div>
            <div className="row">
              {open ? <a className="btn primary small" href={`#/lam/${open.id}`}>Làm tiếp</a>
                : e.ready && <button type="button" className="btn primary small" onClick={async () => go(`#/lam/${await startAttempt(e)}`)}>Làm bài</button>}
              {e.ready && !e.online && GRADER_URL && <a className="btn small" href={`#/dang/${e.id}`}>{e.published ? 'Đã đăng' : 'Đăng công khai'}</a>}
              {!e.online && <a className={'btn small' + (e.ready ? '' : ' primary')} href={`#/soat/${e.id}`}>{e.ready ? 'Sửa đề' : 'Soát đề'}</a>}
              <button type="button" className="link" onClick={async () => { if (confirm(`Xoá “${e.title}” và mọi bài đã làm của đề này?`)) { await removeExam(e.id); refresh(); } }}>Xoá</button>
            </div>
          </div>
          <Tries exam={e} attempts={mine} />
        </li>;
      })}</ul>
    </section>}
    <div className="duo">
    <section className="tpl"><h2>Tự soạn đề</h2>
      <p>Tải file Word có sẵn khung các phần, câu và bảng đáp án. Điền nội dung vào chỗ trong ngoặc vuông, lưu lại rồi thả vào ô phía trên.</p>
      <a className="btn" href={`${import.meta.env.BASE_URL}samples/mau-soan-de.docx`} download="mau-soan-de.docx">Tải mẫu soạn đề (.docx)</a>{' '}
      <a className="btn" href={`${import.meta.env.BASE_URL}samples/mau-soan-de-tieng-anh.docx`} download="mau-soan-de-tieng-anh.docx">Tải mẫu tiếng Anh (.docx)</a>
      <details><summary>Cách điền để web đọc đúng</summary><ul>
        <li>Số câu và A, B, C, D do Word tự đánh. Đừng gõ lại.</li>
        <li>Thêm câu: chép cả câu cùng các phương án rồi dán xuống dưới. Bớt câu: xoá cả câu.</li>
        <li>Không dùng phần nào thì xoá cả phần đó, giữ nguyên tên các phần còn lại.</li>
        <li>Công thức: dùng Insert &gt; Equation của Word, không dùng MathType.</li>
        <li>Hình và bảng: chèn thành dòng riêng dưới câu hỏi, để hình ở kiểu In Line with Text.</li>
        <li>Đề tiếng Anh: giữ số La Mã đầu mỗi mục và dòng TAPESCRIPT, ANSWER KEY. Lời bài nghe ghi “Man:”, “Woman:” hoặc tên người nói ở đầu dòng.</li>
        <li>Giữ dòng HẾT. Đáp án điền vào bảng ở trang cuối, ô thừa để trống.</li>
        <li>Lưu dạng .docx và tải thẳng file Word lên, không cần đổi sang PDF.</li>
      </ul></details>
    </section>
    <section><h2>Chấm bài cho người khác</h2>
      <p>Người làm bấm “Gửi bài để chấm” ở trang kết quả rồi gửi bạn file .realexam. Thả file đó vào ô phía trên để chấm. <a href="#/ai">Cài đặt AI gợi ý điểm</a></p>
    </section>
    </div>
    <p className="muted foot">Bài làm và điểm chỉ lưu trên trình duyệt này. Đề chỉ lên mạng khi bạn bấm đăng công khai.</p>
    </div>
  </main>;
}
