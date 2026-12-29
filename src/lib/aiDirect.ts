/** Gọi AI thẳng từ trình duyệt bằng khoá người chấm tự nhập, dùng khi web chạy trên GitHub Pages không có máy chủ. */
import type Anthropic from '@anthropic-ai/sdk';
import { BAD, GRADE_SYSTEM, type GradeInput, gradeParts, imageParts, pickJson, sumGrade } from '../../worker/src/grade.ts';

export interface AiSettings { base: string; key: string; model: string }
export const PROVIDERS = [
  { base: 'https://api.nightrouter.ai', name: 'NightRouter' },
  { base: 'https://api.anthropic.com', name: 'Anthropic (Claude Console)' },
];
export const MODELS = [
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5, rẻ nhất' },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5, bài khó hoặc chữ khó đọc' },
  { id: 'claude-opus-5-6', name: 'Opus 5.6, mạnh nhất, đắt nhất' },
];

const SLOT = 'real-exam-ai';
export function aiSettings(): AiSettings | null {
  try {
    const s = JSON.parse(localStorage.getItem(SLOT) ?? 'null');
    return s?.key && PROVIDERS.some(p => p.base === s.base) && MODELS.some(m => m.id === s.model) ? s : null;
  } catch { return null; }
}
export const saveAiSettings = (s: AiSettings | null) => (s ? localStorage.setItem(SLOT, JSON.stringify(s)) : localStorage.removeItem(SLOT));

const FORMAT: Record<string, string> = {
  mcq: 'answer là đúng ký hiệu đứng trước phương án đúng, ví dụ "B".',
  tf: 'answer là một chuỗi, mỗi ý một ký tự theo thứ tự: D nếu ý đó đúng, S nếu ý đó sai. Ví dụ "DSDS".',
  short: 'answer là riêng đáp số, không kèm đơn vị, dùng dấu phẩy thập phân. Làm tròn đúng như đề yêu cầu. Câu tiếng Anh thì ghi đúng chữ cần điền hoặc cả câu viết lại, nhiều cách đúng ngăn bằng dấu chấm phẩy.',
  essay: 'answer là đáp án kèm thang điểm từng ý, tổng bằng điểm tối đa của câu.',
};
type Content = Anthropic.ContentBlockParam[];
async function ask(s: AiSettings, system: string, content: Content, max_tokens = 8000): Promise<string> {
  const { default: Client } = await import('@anthropic-ai/sdk');
  const client = new Client({ apiKey: s.key, authToken: null, baseURL: s.base, dangerouslyAllowBrowser: true, timeout: 120000, maxRetries: 1 });
  try {
    const r = await client.messages.create({ model: s.model, max_tokens, output_config: { effort: 'medium' }, system, messages: [{ role: 'user', content }] });
    if (r.stop_reason === 'refusal') throw new Error('AI từ chối chấm bài này. Hãy tự chấm hoặc đổi mô hình.');
    if (r.stop_reason !== 'end_turn') throw new Error(BAD);
    return r.content.map(b => (b.type === 'text' ? b.text : '')).join('');
  } catch (e) {
    if (!(e instanceof Client.APIError)) throw e;
    if (e.status === 401 || e.status === 403) throw new Error('Khoá API không đúng hoặc đã bị khoá.');
    if (e.status === 402) throw new Error('Tài khoản API đã hết tiền.');
    if (e.status === 429) throw new Error('AI đang quá tải hoặc tài khoản đã hết hạn mức. Hãy thử lại sau.');
    if (e.status === undefined) throw new Error('Không kết nối được dịch vụ AI. Hãy kiểm tra mạng.');
    throw new Error(`Dịch vụ AI báo lỗi ${e.status}. Hãy thử lại hoặc đổi mô hình.`);
  }
}

export const testAi = (s: AiSettings) => ask(s, 'Trả lời đúng một từ.', [{ type: 'text', text: 'Trả lời: OK' }], 1000);

export async function directSolve(s: AiSettings, b: { type: string; points: number; text: string; images: string[] }) {
  const r = pickJson(await ask(s,
    'Bạn giải câu hỏi trong đề thi để tạo đáp án tham khảo cho giáo viên kiểm tra lại. Giữ nguyên đề, không sửa câu hỏi. Nếu có ảnh cắt từ đề gốc thì ảnh là bản chuẩn, phần chữ có thể bị máy đọc sai. Chỉ trả về một đối tượng JSON, không kèm chữ nào khác, theo mẫu: {"answer":"đáp án, chuỗi rỗng nếu không giải được","explanation":"lời giải ngắn gọn","confident":true}. Đặt confident là false nếu đề đọc không rõ, thiếu dữ kiện, hoặc không chắc đáp án.',
    [...imageParts(b.images), { type: 'text', text: `<cau_hoi diem_toi_da="${b.points}">\n${b.text}\n</cau_hoi>\n\n${FORMAT[b.type]}` }]));
  if (typeof r.answer !== 'string') throw new Error(BAD);
  return { answer: r.answer, explanation: String(r.explanation ?? ''), confident: r.confident === true };
}

export async function directGrade(s: AiSettings, b: GradeInput) {
  return sumGrade(pickJson(await ask(s, GRADE_SYSTEM, gradeParts(b))), b.points);
}
