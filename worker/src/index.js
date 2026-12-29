/** Máy chủ nhỏ giữ khoá API và chỉ làm một việc: chấm một câu tự luận cho người có mã lớp. */
import { DurableObject } from 'cloudflare:workers';
import Anthropic from '@anthropic-ai/sdk';
import { GRADE_SYSTEM, gradeParts, pickJson, sumGrade } from './grade.ts';

const MAX_BODY = 8 * 1024 * 1024;
const MAX_WRONG = 100; // lượt nhập sai mã mỗi ngày từ một địa chỉ mạng; cả trường có thể chung một địa chỉ

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

/** Đếm lượt trong ngày. Một bản duy nhất nên không đếm sót khi nhiều người nộp cùng lúc. */
export class Counter extends DurableObject {
  async read(day, name) {
    const s = await this.ctx.storage.get('s');
    return s?.day === day ? s.n[name] ?? 0 : 0;
  }
  async add(day, name, limit) {
    let s = await this.ctx.storage.get('s');
    if (s?.day !== day) s = { day, n: {} };
    if ((s.n[name] ?? 0) >= limit) return false;
    s.n[name] = (s.n[name] ?? 0) + 1;
    await this.ctx.storage.put('s', s);
    return true;
  }
}

const same = async (a, b) => {
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s).normalize('NFC').trim())));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0;
};

async function checkCode(req, env, counter, day) {
  const who = 'sai:' + (req.headers.get('cf-connecting-ip') ?? '?');
  if (await counter.read(day, who) >= MAX_WRONG) throw new HttpError(429, 'Nhập sai mã lớp quá nhiều lần. Hãy thử lại ngày mai.');
  let code = '';
  try { code = decodeURIComponent(req.headers.get('x-class-code') ?? ''); } catch { /* coi như sai */ }
  if (await same(code, env.CLASS_CODE)) return;
  await counter.add(day, who, MAX_WRONG);
  throw new HttpError(401, 'Mã lớp không đúng.');
}

const text = (v, max, name) => {
  if (typeof v !== 'string') throw new HttpError(400, 'Dữ liệu gửi lên bị thiếu.');
  if (v.length > max) throw new HttpError(413, `${name} quá dài, AI không chấm được.`);
  return v;
};
const pics = (v, name) => {
  if (!Array.isArray(v) || !v.every(x => typeof x === 'string')) throw new HttpError(400, 'Dữ liệu gửi lên bị thiếu.');
  if (v.length > 6) throw new HttpError(413, `${name} có quá 6 ảnh, AI không chấm được.`);
  return v;
};

async function grade(req, env, counter, day) {
  if (Number(req.headers.get('content-length') ?? Infinity) > MAX_BODY) throw new HttpError(413, 'Ảnh bài làm quá nặng. Hãy bớt ảnh.');
  const b = await req.json().catch(() => { throw new HttpError(400, 'Dữ liệu gửi lên bị hỏng.'); });
  const points = Number(b?.points);
  if (!(points > 0 && points <= 100)) throw new HttpError(400, 'Câu này chưa có điểm tối đa.');
  const input = { points, text: text(b.text, 20000, 'Đề bài'), rubric: text(b.rubric, 20000, 'Đáp án'), work: text(b.work, 20000, 'Bài làm'), images: pics(b.images, 'Đề bài'), photos: pics(b.photos, 'Bài làm') };
  let content;
  try { content = gradeParts(input); } catch (e) { throw new HttpError(400, e.message); }

  if (!await counter.add(day, 'cham', Number(env.DAILY_LIMIT) || 200)) throw new HttpError(429, 'Hôm nay đã hết lượt chấm AI. Người chấm vẫn chấm tay được.');
  const client = new Anthropic({ apiKey: String(env.API_KEY).trim(), authToken: null, baseURL: env.API_BASE, timeout: 90000, maxRetries: 1 });
  const r = await client.messages.create({ model: env.MODEL, max_tokens: 8000, output_config: { effort: 'medium' }, system: GRADE_SYSTEM, messages: [{ role: 'user', content }] });
  if (r.stop_reason !== 'end_turn') throw new HttpError(502, 'AI không chấm được câu này. Hãy nhờ người chấm.');
  try { return sumGrade(pickJson(r.content.map(x => (x.type === 'text' ? x.text : '')).join('')), points); }
  catch (e) { throw new HttpError(502, e.message); }
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin') ?? '';
    const allowed = String(env.ALLOW_ORIGIN).split(',').map(s => s.trim()).includes(origin);
    const headers = {
      'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'origin',
      ...(allowed && { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type, x-class-code', 'access-control-max-age': '86400' }),
    };
    const send = (status, body) => new Response(JSON.stringify(body), { status, headers });
    try {
      const path = new URL(req.url).pathname;
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
      const missing = [!String(env.API_KEY ?? '').trim() && 'API_KEY', !(String(env.CLASS_CODE ?? '').trim().length >= 6) && 'CLASS_CODE (ít nhất 6 ký tự)'].filter(Boolean);
      const day = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // ngày theo giờ Việt Nam
      const counter = env.COUNTER?.get(env.COUNTER.idFromName('chung'));
      if (req.method === 'GET' && path === '/') {
        const loi = await (async () => { await counter.read(day, 'cham'); })().then(() => '', e => String(e?.message ?? e).slice(0, 200));
        return send(200, { ten: 'Real Exam, máy chủ chấm tự luận', sanSang: !missing.length && !loi, ...(missing.length && { conThieu: missing }), ...(loi && { boDem: loi }) });
      }
      if (req.method !== 'POST' || (path !== '/ma-lop' && path !== '/cham')) return send(404, { error: 'Không có địa chỉ này.' });
      if (!allowed) return send(403, { error: 'Trang web này không được phép dùng máy chủ chấm.' });
      if (missing.length) return send(503, { error: 'Máy chủ chấm chưa cài xong.' });
      await checkCode(req, env, counter, day);
      return send(200, path === '/ma-lop' ? { ok: true } : await grade(req, env, counter, day));
    } catch (e) {
      if (e instanceof HttpError) return send(e.status, { error: e.message });
      console.error('cham', e?.status, e?.message);
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return send(502, { error: 'Khoá API trên máy chủ không dùng được. Hãy báo người chấm.' });
      if (e instanceof Anthropic.RateLimitError) return send(502, { error: 'AI đang quá tải. Hãy thử lại sau ít phút.' });
      if (e instanceof Anthropic.APIError) return send(502, { error: 'Không gọi được AI. Hãy thử lại sau.' });
      return send(500, { error: 'Máy chủ chấm bị lỗi. Hãy báo người chấm.' });
    }
  },
};
