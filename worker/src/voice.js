/** Đọc lời bài nghe bằng ElevenLabs. Chỉ người có mã đăng đề dùng được, vì mỗi lần đọc đều tốn credit. */
import { HttpError } from './error.js';

const MAX_CHARS = 2000; // ElevenLabs khuyên mỗi lượt đọc hội thoại không quá 2.000 ký tự

async function call(env, path, body) {
  const r = await fetch((env.ELEVENLABS_BASE || 'https://api.elevenlabs.io') + path, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(120000),
    headers: { 'xi-api-key': String(env.ELEVENLABS_API_KEY).trim(), ...(body && { 'content-type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  }).catch(() => { throw new HttpError(502, 'Không gọi được ElevenLabs. Hãy thử lại sau.'); });
  if (r.ok) return r;
  const why = (await r.text()).slice(0, 600);
  console.error('elevenlabs', r.status, why);
  if (/unusual_activity/.test(why)) throw new HttpError(502, 'ElevenLabs chặn gói miễn phí khi gọi từ máy chủ. Cần nâng gói trả phí.');
  if (/missing_permissions/.test(why)) throw new HttpError(502, 'Khoá ElevenLabs thiếu quyền. Hãy bật Text to Speech và Voices (Read).');
  if (r.status === 402 || /quota|insufficient_credits/.test(why)) throw new HttpError(502, 'Tài khoản ElevenLabs hết credit hoặc gói hiện tại không dùng được giọng này.');
  if (r.status === 401) throw new HttpError(502, 'Khoá ElevenLabs trên máy chủ không đúng.');
  if (r.status === 429) throw new HttpError(502, 'ElevenLabs đang bận. Hãy thử lại sau ít phút.');
  throw new HttpError(502, `ElevenLabs báo lỗi ${r.status}. Hãy thử lại sau.`);
}

export async function voices(env) {
  const list = (await (await call(env, '/v2/voices?voice_type=default&page_size=100')).json()).voices ?? [];
  const en = list.filter(v => !v.labels?.language || /^en/i.test(v.labels.language));
  return en.map(v => ({ id: v.voice_id, name: String(v.name).split(/\s+[-–]\s+/)[0], gender: v.labels?.gender ?? '', accent: v.labels?.accent ?? '' }));
}

export async function speak(req, env, counter, day) {
  const b = await req.json().catch(() => null);
  const ok = Array.isArray(b?.lines) && b.lines.length && b.lines.every(l => typeof l?.text === 'string' && l.text.trim() && /^[A-Za-z0-9]{8,40}$/.test(l.voice));
  if (!ok) throw new HttpError(400, 'Dữ liệu gửi lên bị thiếu.');
  const size = b.lines.reduce((n, l) => n + l.text.length, 0);
  if (size > MAX_CHARS) throw new HttpError(413, 'Lời bài nghe quá dài cho một lượt đọc.');
  const limit = Number(env.TTS_LIMIT) || 20000;
  if (await counter.read(day, 'doc') + size > limit) throw new HttpError(429, `Hôm nay đã đọc gần hết ${limit} ký tự cho phép. Hãy thử lại ngày mai.`);
  const r = await call(env, '/v1/text-to-dialogue?output_format=mp3_44100_128', { model_id: env.TTS_MODEL || 'eleven_v4', language_code: 'en', inputs: b.lines.map(l => ({ text: l.text, voice_id: l.voice })) });
  await counter.add(day, 'doc', Infinity, size);
  return r;
}
