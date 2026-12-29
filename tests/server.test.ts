// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, test } from 'vitest';

let api: Server, fake: Server, base = '';
const seen: any[] = [];
let reply: any = {}, stop = 'end_turn';
const listen = (s: Server) => new Promise<string>(ok => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));

beforeAll(async () => {
  // API giả, chỉ kiểm tra dữ liệu gửi đi và cách xử lý trả về.
  fake = createServer(async (req, res) => {
    let b = '';
    for await (const c of req) b += c;
    seen.push(JSON.parse(b));
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(reply) }] }));
  });
  process.env.ANTHROPIC_BASE_URL = await listen(fake);
  process.env.ANTHROPIC_API_KEY = 'test';
  // @ts-expect-error tệp JS thuần
  const { handleApi } = await import('../server/api.mjs');
  api = createServer(handleApi);
  base = await listen(api);
});
afterAll(() => { api.close(); fake.close(); });
const post = (p: string, b: unknown, type = 'application/json') => fetch(base + p, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(b) });

test('giải câu: gửi ảnh cắt và nhận đáp án có cấu trúc', async () => {
  reply = { answer: 'B', explanation: 'vì', confident: true };
  const r = await post('/api/ai/solve', { type: 'mcq', points: 1, text: 'Câu 1', images: ['data:image/png;base64,AAAA'] });
  expect([r.status, await r.json()]).toEqual([200, reply]);
  expect(seen.at(-1).messages[0].content[0]).toMatchObject({ type: 'image', source: { media_type: 'image/png' } });
  expect(seen.at(-1).output_config.format.type).toBe('json_schema');
});

test('gợi ý điểm không vượt điểm tối đa', async () => {
  reply = { score: 9, feedback: 'tốt' };
  expect(await (await post('/api/ai/grade', { points: 3, text: 'x', work: 'y' })).json()).toEqual({ score: 3, feedback: 'tốt' });
});

test('từ chối yêu cầu sai và phản hồi AI dở dang', async () => {
  expect((await post('/api/ai/solve', { type: 'mcq' }, 'text/plain')).status).toBe(415);
  expect((await post('/api/ai/solve', { type: 'toString' })).status).toBe(400);
  expect((await post('/api/ai/solve', { type: 'mcq', images: ['http://x/a.png'] })).status).toBe(400);
  expect((await fetch(base + '/api/constructor', { method: 'POST' })).status).toBe(404);
  reply = { answer: 'B', explanation: '', confident: true };
  stop = 'refusal';
  expect((await post('/api/ai/solve', { type: 'mcq', text: 'x' })).status).toBe(502);
});
