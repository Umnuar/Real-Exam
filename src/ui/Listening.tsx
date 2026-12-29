import { useEffect, useRef, useState } from 'react';
import type { Exam, Listen } from '../lib/types.ts';
import { getAudio, saveAudio } from '../lib/store.ts';
import { englishVoices, scriptLines, speak } from '../lib/speech.ts';

/** Trình phát khi làm bài. Có giới hạn lượt nghe thì không cho tua. */
export function Player({ exam, plays = 0, onPlay }: { exam: Exam; plays?: number; onPlay?: () => void }) {
  const l = exam.listen;
  const [urls, setUrls] = useState<string[] | null>(null);
  useEffect(() => {
    if (l?.mode !== 'audio') return;
    let made: string[] = [], live = true;
    getAudio(exam.id).then(bs => { if (live) setUrls(made = (bs ?? []).map(b => URL.createObjectURL(b))); });
    return () => { live = false; made.forEach(u => URL.revokeObjectURL(u)); };
  }, [exam.id, l?.mode]);
  if (!l || l.mode === 'skip') return null;
  if (l.mode === 'out') return <div className="listen"><p><b>Phần nghe</b></p><p>Người coi thi phát bài nghe. Web không có file âm thanh.</p></div>;
  const left = l.plays === null || !onPlay ? null : Math.max(0, l.plays - plays);
  const start = () => onPlay?.();
  return <div className="listen">
    <p><b>Phần nghe</b>{left !== null && <span className="muted"> {left ? `Còn ${left} lượt nghe` : 'Đã hết lượt nghe'}</span>}</p>
    {l.mode === 'script' ? <Speech text={exam.script ?? ''} left={left} onStart={start} />
      : urls === null ? <p className="muted">Đang mở file nghe…</p>
        : !urls.length ? <p className="error">Máy này không có file nghe. Hãy tải lại file ở trang soát đề.</p>
          : <Audio urls={urls} names={l.names ?? []} left={left} onStart={start} />}
  </div>;
}

function Audio({ urls, names, left, onStart }: { urls: string[]; names: string[]; left: number | null; onStart: () => void }) {
  const refs = useRef<(HTMLAudioElement | null)[]>([]);
  // Nhiều file nối tiếp nhau tính là một lượt nghe.
  const [at, setAt] = useState(-1);
  const [on, setOn] = useState(false);
  const [p, setP] = useState(0);
  const [bad, setBad] = useState(false);
  const fail = () => { setBad(true); setOn(false); };
  if (left === null) return <>{urls.map((u, i) => <figure key={u}>{urls.length > 1 && <figcaption>{names[i]}</figcaption>}<audio controls preload="metadata" src={u} onError={fail} /></figure>)}{bad && <Broken />}</>;
  const play = (i: number) => refs.current[i]?.play().then(() => setOn(true), fail);
  return <div className="row">
    {urls.map((u, i) => <audio key={u} ref={e => { refs.current[i] = e; }} src={u} preload="auto" onError={fail}
      onTimeUpdate={e => setP(e.currentTarget.currentTime / (e.currentTarget.duration || 1))}
      onEnded={() => { if (i + 1 < urls.length) { setAt(i + 1); setP(0); play(i + 1); } else { setAt(-1); setOn(false); setP(0); } }} />)}
    <button type="button" className="btn small primary" disabled={at < 0 && !left} onClick={() => {
      if (on) { refs.current[at]?.pause(); setOn(false); }
      else if (at >= 0) play(at);
      else { setAt(0); onStart(); refs.current[0]!.currentTime = 0; play(0); }
    }}>{on ? 'Tạm dừng' : at >= 0 ? 'Nghe tiếp' : 'Bắt đầu nghe'}</button>
    <progress value={at < 0 ? 0 : (at + p) / urls.length} max={1} aria-label="Đã nghe" />
    {bad && <Broken />}
  </div>;
}
const Broken = () => <p className="error" role="alert">Trình duyệt không phát được file này. Hãy dùng file MP3.</p>;

export function Speech({ text, left, onStart }: { text: string; left: number | null; onStart?: () => void }) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[] | null>(null);
  const [i, setI] = useState(-1);
  const [error, setError] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const lines = scriptLines(text);
  useEffect(() => { englishVoices().then(setVoices); return () => stop.current?.(); }, []);
  if (voices === null) return <p className="muted">Đang tìm giọng đọc tiếng Anh…</p>;
  if (!voices.length) return <p className="error">Trình duyệt này không có giọng đọc tiếng Anh. Hãy mở bằng Chrome, Edge hoặc Safari.</p>;
  const end = (ok: boolean) => { stop.current = null; setI(-1); setError(!ok); };
  return <>
    <div className="row">
      <button type="button" className="btn small primary" disabled={i < 0 && left === 0 || !lines.length} onClick={() => {
        if (i >= 0) { stop.current?.(); return end(true); }
        setError(false); onStart?.();
        stop.current = speak(lines, voices, setI, end);
      }}>{i >= 0 ? 'Dừng đọc' : 'Bắt đầu nghe'}</button>
      <progress value={Math.max(0, i)} max={lines.length || 1} aria-label="Đã đọc" />
    </div>
    <p className="muted">Giọng máy đọc, không phải băng gốc.{left !== null && ' Bấm dừng giữa chừng vẫn tính một lượt.'}</p>
    {error && <p className="error" role="alert">Máy đọc bị ngắt. Hãy bấm nghe lại.</p>}
  </>;
}

/** Chọn cách phát phần nghe khi soát đề. */
export function ListenSetup({ exam, update }: { exam: Exam; update: (f: (e: Exam) => void) => void }) {
  const l = exam.listen, mode = l?.mode;
  const [error, setError] = useState('');
  const set = (x: Partial<Listen> & { mode: Listen['mode'] }) => update(e => { e.listen = { plays: 2, ...e.listen, ...x }; });
  const pick = async (files: FileList | null) => {
    const list = [...(files ?? [])];
    if (!list.length) return;
    if (list.some(f => !f.type.startsWith('audio/') && !/\.(mp3|m4a|wav|ogg|aac)$/i.test(f.name))) return setError('Hãy chọn file âm thanh, ví dụ MP3.');
    if (list.reduce((n, f) => n + f.size, 0) > 150e6) return setError('File nghe nặng quá 150 MB. Hãy dùng file nhẹ hơn.');
    list.sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));
    try { await saveAudio(exam.id, list); setError(''); set({ mode: 'audio', names: list.map(f => f.name) }); }
    catch { setError('Không lưu được file nghe. Bộ nhớ trình duyệt có thể đã đầy.'); }
  };
  const ITEMS: [Listen['mode'], string, string][] = [
    ['audio', 'Dùng file âm thanh', 'Chọn file MP3 đi kèm đề.'],
    ['script', 'Máy đọc lời bài nghe', exam.script ? 'Đã tìm thấy lời bài nghe trong file. Hãy đọc lại trước khi dùng.' : 'Dán lời bài nghe, trình duyệt đọc bằng giọng tiếng Anh.'],
    ['out', 'Phát bên ngoài', 'Bạn tự bật băng, học sinh chỉ trả lời trên web.'],
    ['skip', 'Bỏ phần nghe', 'Không giao và không tính điểm các câu nghe.'],
  ];
  return <section className={'listen setup' + (mode ? '' : ' warn')} id="phan-nghe">
    <h2>Phần nghe</h2>
    <p className="muted">Web không tự tạo nội dung nghe. Hãy chọn cách phát.</p>
    <div role="radiogroup" aria-label="Cách phát phần nghe">{ITEMS.map(([k, t, d]) => <label key={k} className="way">
      <input type="radio" name="nghe" checked={mode === k} onChange={() => set({ mode: k })} /><span><b>{t}</b><small>{d}</small></span></label>)}</div>
    {mode === 'audio' && <div className="row"><label className="btn small">{l?.names?.length ? 'Đổi file' : 'Chọn file nghe'}<input type="file" accept="audio/*,.mp3,.m4a,.wav" multiple hidden onChange={e => { pick(e.target.files); e.target.value = ''; }} /></label>
      {l?.names?.length ? <span>{l.names.join(', ')}</span> : <span className="bad">Chưa có file nghe</span>}</div>}
    {mode === 'script' && <label>Lời bài nghe<textarea key={exam.script} rows={6} lang="en" defaultValue={exam.script ?? ''} placeholder={'Woman: Good morning.\nMan: Hello, can I help you?'} onBlur={e => { const v = e.target.value.trim(); if (v !== (exam.script ?? '')) update(x => { x.script = v || undefined; }); }} />
      <small className="muted">Ghi “Man:”, “Woman:” đầu dòng để đổi giọng. Học sinh chỉ thấy lời này sau khi nộp bài.</small></label>}
    {(mode === 'audio' && !!l?.names?.length || mode === 'script' && exam.script) && <>
      <label>Số lượt nghe<select value={l?.plays ?? ''} onChange={e => update(x => { x.listen!.plays = e.target.value ? Number(e.target.value) : null; })}><option value="1">1 lượt</option><option value="2">2 lượt</option><option value="3">3 lượt</option><option value="">Không giới hạn</option></select></label>
      <details><summary>Nghe thử</summary><Player key={`${mode}${l?.names}`} exam={exam} /></details></>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}

/** Phần nghe đã đủ để làm bài chưa. */
export const listenReady = (e: Exam) => !e.sections.some(s => s.listening && s.questions.length) || (!!e.listen
  && (e.listen.mode === 'out' || e.listen.mode === 'skip' || (e.listen.mode === 'audio' ? !!e.listen.names?.length : !!e.script)));
