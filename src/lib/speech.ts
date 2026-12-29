/** Máy đọc lời bài nghe bằng giọng tiếng Anh có sẵn trong trình duyệt. */
export interface Line { who: string | null; text: string }

/** "Woman: Hello." → tên người nói không đọc lên, chỉ dùng để đổi giọng. Câu dài cắt nhỏ vì Chrome hay dừng giữa chừng. */
export function scriptLines(script: string): Line[] {
  const out: Line[] = [];
  let who: string | null = null;
  for (const raw of script.split('\n').map(t => t.trim()).filter(Boolean)) {
    const m = /^([A-Z][\p{L}.]*(?:\s+[\p{L}\d.]+){0,2})\s*:\s+(.+)$/su.exec(raw);
    const named = m && !/^(?:Question|Conversation|Part|Section|Dialogue|Track|Exercise|Task)\b/i.test(m[1]);
    if (named) who = m[1]; else if (!m && /^\d|^(?:Question|Conversation|Part)/i.test(raw)) who = null;
    const text = named ? m[2] : raw;
    for (const s of text.match(/[^.!?]+(?:[.!?]+["”’']?|$)/g) ?? [text]) {
      const last = out[out.length - 1];
      if (last && last.who === who && last.text.length + s.length < 160 && text.includes(last.text)) last.text += s;
      else if (s.trim()) out.push({ who, text: s.trimStart() });
    }
  }
  return out.map(l => ({ ...l, text: l.text.trim() }));
}

export type Gender = 'male' | 'female';
const MEN = 'man|boy|male|father|dad|son|brother|uncle|grandfather|grandpa|husband|mr|sir|ben|tom|john|david|peter|mike|michael|james|jack|paul|mark|nick|daniel|dan|robert|bob|harry|alex|kevin|tony|phong|nam|minh|hung|hùng|duc|đức|long|tuan|tuấn|quan|quân|dung|dũng|hai|hải|son|sơn|huy|bao|bảo|khoa|viet|việt';
const WOMEN = 'woman|girl|female|mother|mum|mom|daughter|sister|aunt|grandmother|grandma|wife|mrs|ms|miss|madam|mary|anna|ann|anne|jane|lisa|linda|sarah|emma|kate|lucy|susan|julia|laura|helen|alice|amy|jenny|nancy|sue|rose|mai|lan|hoa|huong|hương|linh|trang|thao|thảo|nga|ha|hà|ngoc|ngọc|phuong|phương|nhung|hanh|hạnh|van|vân|chi';
const has = (list: string, t: string) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, 'iu').test(t);
/** Đoán nam nữ theo cách gọi trong lời thoại, chỉ để chọn giọng; người soát sửa lại được. */
export const genderOf = (who: string | null): Gender | null => (!who ? null : has(WOMEN, who) ? 'female' : has(MEN, who) ? 'male' : null);

export const canSpeak = () => typeof speechSynthesis !== 'undefined';
export function englishVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!canSpeak()) return Promise.resolve([]);
  const get = () => speechSynthesis.getVoices().filter(v => /^en([-_]|$)/i.test(v.lang));
  return new Promise(done => {
    if (get().length) return done(get());
    // Chrome nạp danh sách giọng sau khi mở trang.
    const end = () => { clearTimeout(t); speechSynthesis.removeEventListener('voiceschanged', end); done(get()); };
    const t = setTimeout(end, 2500);
    speechSynthesis.addEventListener('voiceschanged', end);
  });
}

export function speak(lines: Line[], voices: SpeechSynthesisVoice[], onLine: (i: number) => void, onEnd: (ok: boolean) => void, rate: () => number = () => 1): () => void {
  const people = [...new Set(lines.map(l => l.who).filter(Boolean))];
  const female = (v: SpeechSynthesisVoice) => /female|woman|zira|samantha|jenny|aria|susan|karen|hazel|libby/i.test(v.name);
  const pool = [voices.find(female), voices.find(v => !female(v))].filter(v => !!v) as SpeechSynthesisVoice[];
  let live = true, i = -1;
  const step = () => {
    if (!live) return;
    if (++i >= lines.length) { live = false; return onEnd(true); }
    onLine(i);
    const l = lines[i], u = new SpeechSynthesisUtterance(l.text), k = l.who ? people.indexOf(l.who) : 0;
    const man = genderOf(l.who) === 'male', woman = genderOf(l.who) === 'female';
    const v = pool[man ? pool.length - 1 : woman ? 0 : k % (pool.length || 1)] ?? voices[0];
    u.voice = v; u.lang = v.lang; u.rate = 0.9 * rate();
    // Máy chỉ có một giọng thì đổi cao độ để phân biệt người nói.
    if (l.who && pool.length < 2) u.pitch = man ? 0.75 : woman ? 1.15 : k % 2 ? 0.8 : 1.15;
    u.onend = step;
    u.onerror = () => { if (live) { live = false; onEnd(false); } };
    speechSynthesis.speak(u);
  };
  speechSynthesis.cancel();
  step();
  return () => { live = false; speechSynthesis.cancel(); };
}
