import { useEffect, useState } from 'react';
import { MODELS, PROVIDERS, aiSettings, saveAiSettings, testAi } from '../lib/aiDirect.ts';

export function AiPage() {
  const [s, setS] = useState(() => aiSettings() ?? { base: PROVIDERS[0].base, key: '', model: MODELS[0].id });
  const [on, setOn] = useState(() => !!aiSettings());
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = 'Chấm tự luận bằng AI'; }, []);
  const host = PROVIDERS.find(p => p.base === s.base)!.name;
  return <main className="page">
    <p><a href="#/">Về trang đầu</a></p>
    <h1>Chấm tự luận bằng AI</h1>
    <p>AI đọc đề, hướng dẫn chấm và bài làm rồi gợi ý điểm từng ý. Bạn xem lại và chốt điểm.</p>
    <form className="aiform" onSubmit={async e => {
      e.preventDefault();
      const v = { ...s, key: s.key.trim() };
      if (!v.key) return setMsg({ ok: false, t: 'Hãy nhập khoá API.' });
      setBusy(true); setMsg(null);
      try { await testAi(v); saveAiSettings(v); setS(v); setOn(true); setMsg({ ok: true, t: 'Khoá dùng được. AI đã bật trên trình duyệt này.' }); }
      catch (x) { setMsg({ ok: false, t: x instanceof Error ? x.message : 'Không gọi được AI.' }); }
      setBusy(false);
    }}>
      <label>Dịch vụ<select value={s.base} onChange={e => setS({ ...s, base: e.target.value })}>{PROVIDERS.map(p => <option key={p.base} value={p.base}>{p.name}</option>)}</select></label>
      <label>Khoá API<input type="password" autoComplete="off" spellCheck={false} value={s.key} onChange={e => setS({ ...s, key: e.target.value })} /></label>
      <label>Mô hình<select value={s.model} onChange={e => setS({ ...s, model: e.target.value })}>{MODELS.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <div className="row">
        <button className="btn primary" disabled={busy}>{busy ? 'Đang thử khoá…' : 'Thử và lưu'}</button>
        {on && <button type="button" className="btn" onClick={() => { saveAiSettings(null); setOn(false); setS({ ...s, key: '' }); setMsg({ ok: true, t: 'Đã xoá khoá và tắt AI.' }); }}>Xoá khoá</button>}
      </div>
      {msg && <p className={msg.ok ? '' : 'error'} role="status">{msg.t}</p>}
    </form>
    <ul className="muted">
      <li>Khoá lưu trong trình duyệt này. Đừng nhập trên máy học sinh hay máy dùng chung.</li>
      <li>Khi bấm gợi ý điểm, đề và bài làm của câu đó được gửi tới {host}. Mỗi lần gọi đều tính tiền vào khoá của bạn.</li>
    </ul>
  </main>;
}
