/** Biến lời bài nghe thành file MP3 bằng giọng ElevenLabs qua máy chủ. */
import { joinMp3 } from './mp3.ts';
import { publishPost } from './online.ts';
import { type Gender, genderOf, scriptLines } from './speech.ts';

export interface Voice { id: string; name: string; gender: string; accent: string }
export interface Turn { who: string | null; text: string; gap: boolean }
const MAX = 1800;
const HEAD = /^(?:Question|Conversation|Part|Section|Dialogue|Track|Exercise|Task)\b|^\d{1,2}\s*[.)]/i;

/** Gộp câu liền nhau của cùng một người. Mục mới ("Conversation 2") thì nghỉ một nhịp dài. */
export function turnsOf(script: string): Turn[] {
  const out: Turn[] = [];
  for (const l of scriptLines(script)) {
    // Chữ trong ngoặc vuông bị mô hình hiểu là lệnh diễn cảm.
    const text = l.text.replace(/\[[^\]]*\]/g, ' ').replace(/_{2,}/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/[\p{L}\d]/u.test(text)) continue;
    const gap = out.length > 0 && l.who === null && HEAD.test(text), last = out[out.length - 1];
    if (last && !gap && last.who === l.who && last.text.length + text.length < MAX) last.text += ' ' + text;
    else out.push({ who: l.who, text, gap });
  }
  return out;
}
export function chunksOf(turns: Turn[]): Turn[][] {
  const out: Turn[][] = [];
  let size = 0;
  for (const t of turns) {
    if (!out.length || t.gap || size + t.text.length > MAX) { out.push([]); size = 0; }
    out[out.length - 1].push(t);
    size += t.text.length;
  }
  return out;
}
export const speakersOf = (turns: Turn[]) => [...new Set(turns.map(t => t.who))];

/** Bốc ngẫu nhiên, mỗi người một giọng, đúng nam nữ nếu biết. Tránh giọng vừa dùng để lần tạo lại nghe khác. */
export function castVoices(who: (string | null)[], genders: Record<string, Gender>, list: Voice[], avoid: string[] = [], random = Math.random): Map<string | null, Voice> {
  const cast = new Map<string | null, Voice>(), used = new Set<string>();
  for (const w of who) {
    const g = genders[w ?? ''] ?? genderOf(w);
    const same = g ? list.filter(v => v.gender === g) : list, pool = same.length ? same : list;
    const best = [(v: Voice) => !used.has(v.id) && !avoid.includes(v.name), (v: Voice) => !used.has(v.id), () => true].map(f => pool.filter(f)).find(l => l.length)!;
    const v = best[Math.floor(random() * best.length)];
    used.add(v.id);
    cast.set(w, v);
  }
  return cast;
}

export async function makeAudio(script: string, genders: Record<string, Gender>, avoid: string[], code: string, progress: (r: number) => void): Promise<{ file: File; voices: string[] }> {
  const turns = turnsOf(script), chunks = chunksOf(turns);
  const list: Voice[] = await (await publishPost('/giong', code)).json();
  if (!list.length) throw new Error('Tài khoản ElevenLabs không có giọng tiếng Anh nào.');
  const cast = castVoices(speakersOf(turns), genders, list, avoid);
  const parts: { data: Uint8Array; gap: number }[] = [];
  for (const c of chunks) {
    progress(parts.length / chunks.length);
    const r = await publishPost('/doc', code, { lines: c.map(t => ({ text: t.text, voice: cast.get(t.who)!.id })) });
    parts.push({ data: new Uint8Array(await r.arrayBuffer()), gap: c[0].gap ? 2 : 0.4 });
  }
  return { file: new File([joinMp3(parts)], 'bai-nghe.mp3', { type: 'audio/mpeg' }), voices: [...new Set([...cast.values()].map(v => v.name))] };
}
