import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { expect, test } from 'vitest';
import { parseDocx } from '../src/lib/docx.ts';
import { joinMp3 } from '../src/lib/mp3.ts';
import { segment } from '../src/lib/segment.ts';
import { genderOf } from '../src/lib/speech.ts';
import { castVoices, chunksOf, speakersOf, turnsOf } from '../src/lib/tts.ts';

const file = readFileSync('public/samples/mau-soan-de-tieng-anh.docx');
const KEYS: Record<string, string[]> = {
  I: ['T', 'F', 'F', 'T'], II: ['A', 'C', 'B', 'A'], III: ['D', 'A'], IV: ['B', 'C', 'A', 'D'], V: ['beautiful', 'carefully', 'colour / color', 'unhappy'],
  VI: ['A', 'B', 'C', 'D', 'A'], VII: ['D', 'C', 'B', 'A', 'B'], VIII: ['I have lived here for ten years.', 'She said (that) she was tired.', 'He is too young to drive.', 'The house was built in 1990.'],
};
const kids = (e: Element) => [...e.children];
const text = (e: Element) => [...e.getElementsByTagName('w:t')].map(t => t.textContent).join('');
async function read(edit: (body: Element) => void) {
  const z = await JSZip.loadAsync(file);
  const doc = new DOMParser().parseFromString(await z.file('word/document.xml')!.async('string'), 'application/xml');
  edit(kids(doc.documentElement)[0]);
  z.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  const b = await z.generateAsync({ type: 'arraybuffer' });
  return segment(await parseDocx({ arrayBuffer: async () => b } as Blob), { wrap: false, fileName: 'mau.docx' });
}
function fill(body: Element) {
  let n = 0;
  for (const t of body.getElementsByTagName('w:t')) t.textContent = t.textContent!.replace(/\[[^\]]+\]/g, m => (m === '[Sentence]' ? `The word is ______ number ${++n}. (HAPPY)` : m === '[Passage]' ? 'We like (1) ______ and (2) ______ here.' : `word ${++n}`));
  let roman = '';
  for (const e of kids(body)) {
    if (e.nodeName === 'w:p') roman = /^([IVX]+)\.$/.exec(text(e))?.[1] ?? roman;
    if (e.nodeName !== 'w:tbl') continue;
    const rows = [...e.getElementsByTagName('w:tr')].map(r => [...r.getElementsByTagName('w:tc')]);
    KEYS[roman].forEach((v, i) => {
      const p = (rows[0].length === 2 ? rows[i][1] : rows[1][i + 1]).getElementsByTagName('w:p')[0];
      const r = p.ownerDocument.createElementNS(p.namespaceURI, 'w:r'), t = p.ownerDocument.createElementNS(p.namespaceURI, 'w:t');
      t.textContent = v; r.append(t); p.append(r);
    });
  }
}
const all = (s: Awaited<ReturnType<typeof read>>) => s.sections.flatMap(x => x.questions);

test('mẫu tiếng Anh điền đủ: đúng mục, điểm, đáp án, lời nghe', async () => {
  const s = await read(fill);
  expect(s.sections.map(x => [x.type, x.questions.length])).toEqual([['mcq', 4], ['mcq', 4], ['mcq', 2], ['mcq', 4], ['short', 4], ['mcq', 5], ['mcq', 5], ['short', 4], ['essay', 1]]);
  expect(all(s).flatMap(q => q.flags)).toEqual([]);
  expect(s.warnings).toEqual([]);
  expect(s.minutes).toBe(60);
  expect(s.title).toMatch(/^ENGLISH TEST/);
  expect(all(s).reduce((n, q) => n + q.points, 0)).toBeCloseTo(10);
  Object.values(KEYS).forEach((k, i) => expect(s.sections[i].questions.map(q => q.answer)).toEqual(k.map(v => v.replace(' / ', '; '))));
  expect(s.sections[8].questions[0].answer).toBeTruthy();
  expect(s.sections.map(x => !!x.listening)).toEqual([true, true, false, false, false, false, false, false, false]);
  expect(speakersOf(turnsOf(s.script!))).toEqual(['Woman', 'Man']);
});

test('mẫu tiếng Anh chưa điền: câu nào cũng bị gắn cờ, không có đáp án hay lời nghe giả', async () => {
  const s = await read(() => {});
  expect(all(s)).toHaveLength(33);
  expect(all(s).every(q => q.flags.length > 0)).toBe(true);
  expect(all(s).every(q => !q.answer)).toBe(true);
  expect(s.script).toBeUndefined();
  expect(s.warnings.length).toBeGreaterThan(0);
});

test('xoá cả mục IV và phần nghe: đáp án các mục sau vẫn đúng chỗ', async () => {
  const s = await read(body => {
    fill(body);
    let del = false;
    for (const e of kids(body)) {
      const t = text(e);
      if (/^PART A|^IV\. Choose/.test(t)) del = true;
      if (/^PART B|^V\. Give/.test(t)) del = false;
      if (del) e.remove();
    }
  });
  expect(s.sections.map(x => x.questions.map(q => q.answer).join())).toEqual(expect.arrayContaining([KEYS.VI.join(), KEYS.VII.join(), KEYS.III.join()]));
  expect(s.sections).toHaveLength(6);
  expect(all(s).flatMap(q => q.flags)).toEqual([]);
});

const VOICES = ['a', 'b', 'c'].flatMap(x => [{ id: `f${x}`, name: `F${x}`, gender: 'female', accent: '' }, { id: `m${x}`, name: `M${x}`, gender: 'male', accent: '' }]);
test('gộp lượt nói, tách đoạn, bốc giọng', () => {
  const t = turnsOf('Conversation 1\nWoman: Hello. How are you?\nMan: Fine [laughs], thanks.\nConversation 2\nMai: Hi, Ben.\nBen: Hi.');
  expect(t.map(x => [x.who, x.gap])).toEqual([[null, false], ['Woman', false], ['Man', false], [null, true], ['Mai', false], ['Ben', false]]);
  expect(t[1].text).toBe('Hello. How are you?');
  expect(t[2].text).not.toContain('laughs');
  expect(chunksOf(t)).toHaveLength(2);
  const long = turnsOf('Man: ' + 'This is a long talk about trees. '.repeat(200));
  expect(chunksOf(long).every(c => c.reduce((n, x) => n + x.text.length, 0) <= 2000)).toBe(true);
  expect(long.map(x => x.text).join(' ')).toBe('This is a long talk about trees. '.repeat(200).trim());
  expect(['Mr Brown', 'Mrs Brown', 'Woman', 'Nam', 'Interviewer', null].map(genderOf)).toEqual(['male', 'female', 'female', 'male', null, null]);
  for (let i = 0; i < 50; i++) {
    const c = castVoices(['Mai', 'Ben', 'Lan', null], {}, VOICES, ['Fa']);
    expect(c.get('Mai')!.gender).toBe('female');
    expect(c.get('Ben')!.gender).toBe('male');
    expect(new Set([...c.values()].map(v => v.id)).size).toBe(4);
    expect([c.get('Mai')!.name, c.get('Lan')!.name]).not.toContain('Fa');
  }
  expect(castVoices(['Mai'], { Mai: 'male' }, VOICES).get('Mai')!.gender).toBe('male');
});

test('nối MP3: bỏ nhãn ID3 và khung Info, chèn khoảng lặng đúng độ dài', async () => {
  const frame = (fill: number) => { const f = new Uint8Array(417).fill(fill); f.set([0xff, 0xfb, 0x90, 0xc4]); return f; };
  const info = frame(0); info.set([...'Info'].map(c => c.charCodeAt(0)), 21);
  const clip = new Uint8Array([...'ID3'].map(c => c.charCodeAt(0)).concat([4, 0, 0, 0, 0, 0, 5, 1, 2, 3, 4, 5], [...info], [...frame(7)]));
  const size = joinMp3([{ data: clip, gap: 2 }, { data: clip, gap: 1 }]).size;
  expect(size).toBe(417 * (2 + Math.round(44100 / 1152)));
  expect(() => joinMp3([{ data: new Uint8Array(500), gap: 0 }])).toThrow('hỏng');
});
