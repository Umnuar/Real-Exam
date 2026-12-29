/** Quy tắc riêng của đề tiếng Anh: mục I, II, III, lời chỉ dẫn, đáp án bằng chữ, lời bài nghe. */
import { type Block, plain, textOf } from './rich.ts';
import type { Option, Question } from './types.ts';

const VI = /[đĐăĂơƠưƯ\u1EA0-\u1EF9]/;
const VERB = 'Read|Mark|Choose|Circle|Pick|Listen|You will hear|Rewrite|Complete|Fill|Give|Put|Supply|Find|Identify|Write|Answer|Decide|Match|Arrange|Rearrange|Reorder|Combine|Use|Make|Look at|Indicate|Select|Underline|Correct';
const INSTR = new RegExp(`^\\s*(?:${VERB})\\b.*\\b(?:following|passages?|sentences?|paragraphs?|correct|best|words?|brackets?|blanks?|gaps?|letters?|answers?|statements?|questions?|texts?|conversations?|recording|mistakes?|advertisement|leaflet)\\b`, 's');
export const isInstruction = (t: string) => t.length >= 20 && t.length < 600 && INSTR.test(t);

export function isEnglish(texts: string[]): boolean {
  const stop = texts.findIndex(t => /^[\s\-–—_.*=]*(?:HẾT|THE END|(?:BẢNG\s+)?ĐÁP\s*ÁN|HƯỚNG DẪN (?:GIẢI|CHẤM)|ANSWER\s+KEY)/i.test(t) && t.length < 90);
  const body = (stop > 0 ? texts.slice(0, stop) : texts).filter(t => t.trim());
  const vi = body.filter(t => VI.test(t)).length / (body.length || 1);
  if (body.some(isInstruction)) return vi < 0.4;
  return vi < 0.6 && /TIẾNG\s+ANH|\bENGLISH\b/i.test(body.slice(0, 15).join(' '));
}

const ROMAN_HEAD = /^\s*[IVX]{1,5}\s*[.):–-]\s*(?=[\p{Lu}(])/u;
const SUB_HEAD = /^\s*(?:(?:Exercise|Task|Bài tập)\s+(?:\d{1,2}|[A-H])|(?:Part|Section|PART|SECTION)\s+(?:\d{1,2}|[A-H]|ONE|TWO|THREE|FOUR|FIVE))(?=\s*[.:–(-]|\s*$)/u;
const SKILL_HEAD = /^\s*(?:[A-H]\s*[.):–-]\s*)?(?:LISTENING|READING|WRITING|SPEAKING|PHONETICS|PRONUNCIATION|VOCABULARY|GRAMMAR|LANGUAGE|LEXICO|USE OF ENGLISH)/;
const PART_HEAD = /^\s*(?:PHẦN|PART|SECTION)\s+(?:[IVX]+|[A-H]|\d|ONE|TWO|THREE|FOUR|FIVE)(?![\p{L}\d])/iu;
export const isEnglishHeading = (t: string) => t.length < 500 && (ROMAN_HEAD.test(t) || SUB_HEAD.test(t) || (t.length < 110 && SKILL_HEAD.test(t)));
export const isPartHead = (t: string) => PART_HEAD.test(t) || SKILL_HEAD.test(t);
export const isListening = (t: string) => /\blisten(?:ing)?\b|you will hear|bài nghe|phần nghe|nghe (?:và|đoạn|hội thoại)/i.test(t);

/** "3. Choose the best answer…" là tên mục nếu ngay dưới lại đánh số câu từ đầu. Bản scan hay đọc I. thành l. hoặc 1. */
const LOOSE_HEAD = /^\s*(?:[IVXLHl|!]{1,6}(?:\s*[.):,]\s*|\s+)|\d{1,2}\s*[.):]\s*)(?=\p{Lu})/u;
export function numberedHead(t: string): { num: number | null; kind: Kind } | null {
  const m = LOOSE_HEAD.exec(t), rest = m ? t.slice(m[0].length) : '';
  if (!m || !isInstruction(rest) || /_{3,}|…{2,}|\.{5,}/.test(rest)) return null;
  const kind = kindOf(rest), n = /\d+/.exec(m[0]);
  return kind && (!n || kind !== 'essay') ? { num: n ? Number(n[0]) : null, kind } : null;
}

/** tfn: câu True/False (có khi thêm Not Given). open: viết lại câu, có nhiều cách đúng. */
export type Kind = 'mcq' | 'tfn' | 'essay' | 'open' | 'short';
export function kindOf(t: string): Kind | null {
  if (/\btrue\b.{0,40}\bfalse\b|\bT\b.{0,20}\bF\b|đúng.{0,20}\bsai\b|\byes\b.{0,20}\bno\b.{0,30}not given/is.test(t)) return 'tfn';
  if (/letters?\s+A\b|\bA\s*,\s*B\b|\bA\s*(?:\/|or)\s*B\b|(?:correct|best) (?:answer|option|arrangement)|^\W*(?:[IVX]+\W+)?(?:choose|circle|pick) the (?:word|one|best|correct)|chọn (?:từ|đáp án|phương án|câu)|khoanh/i.test(t)) return 'mcq';
  if (/write (?:a|an|your)\b.{0,60}\b(?:paragraph|essay|letter|e-?mail|passage|text|report|review|story|description|postcard)|(?:paragraph|essay)\b.{0,30}\babout\b|viết (?:một |1 )?(?:đoạn|bài|bức thư|thư|email)/is.test(t)) return 'essay';
  if (/rewrit|second sentence|same meaning|without changing|transform|combine|make (?:complete |full |meaningful )?(?:sentences|questions)|(?:write|make) .{0,30}sentences|answer the .{0,20}questions|mistakes?|errors?|rearrange|reorder|put the words .{0,20}order|viết lại|viết câu|đặt câu|trả lời (?:các )?câu hỏi|sắp xếp|sửa lỗi|tìm lỗi/is.test(t)) return 'open';
  if (/\bfill\b|complete|(?:correct|right|suitable|proper) (?:forms?|tenses?|words?|prepositions?|articles?)|supply|bracket|one word|no more than|match|\bblanks?\b|\bgaps?\b|điền|dạng đúng|chia (?:động từ|thì)|nối/i.test(t)) return 'short';
  return null;
}
/** Đề yêu cầu một bài viết duy nhất nên số 1, 2, 3 bên dưới là gợi ý, không phải câu hỏi. */
export const isSingleWriting = (t: string) => /write (?:a|an)\b|viết (?:một |1 )?(?:đoạn|bài|bức thư|thư)/i.test(t);

export function tfnOptions(t: string): Option[] {
  const yes = /\byes\b.{0,20}\bno\b/is.test(t) && !/\btrue\b/i.test(t);
  const o = yes ? [['Y', 'Yes'], ['N', 'No']] : [['T', 'True'], ['F', 'False']];
  if (/not (?:given|mentioned)|\bNG\b|no information/i.test(t)) o.push(['NG', 'Not Given']);
  return o.map(([key, html]) => ({ key, html }));
}

export const SCRIPT_HEAD = /^[\s\-–—.*IVX:)]*(?:(?:AUDIO|TAPE|LISTENING)\s*[-–]?\s*(?:TRAN)?SCRIPTS?|TRANSCRIPTS?|LỜI BÀI NGHE|NỘI DUNG BÀI NGHE)(?!\p{L})/iu;
export const KEY_HEAD_EN = /^[\s\-–—.*]*(?:SUGGESTED\s+)?(?:KEYS?|ANSWERS?(?:\s+KEYS?)?)\s*[:.]?\s*$/i;
export const SOLUTION_EN = /^\s*(?:Answer|Key|Explanation)\s*:/i;

const blanksIn = (html: string) => (plain(html).match(/_{2,}|…+|\.{4,}/g) ?? []).length;

/** Đổi đáp án trong file về dạng web chấm được. Không tự sửa chữ. */
export function normalizeEnglish(q: Question, raw: string): string | null {
  const v = raw.replace(/\s+/g, ' ').trim();
  if (!v) return null;
  if (q.type === 'mcq') {
    const w = /^(true|false|not given|not mentioned|yes|no|đúng|sai)\b/i.exec(v)?.[1].toLowerCase();
    const key = w ? ({ true: 'T', false: 'F', 'not given': 'NG', 'not mentioned': 'NG', yes: 'Y', no: 'N', đúng: 'T', sai: 'F' } as Record<string, string>)[w]
      : /^(NG|[A-Z])(?=\s*$|\s*[.):,;–-]|\s+\(|\s+=)/.exec(v)?.[1] ?? (v.length === 1 ? v.toUpperCase() : undefined);
    return q.options.find(o => o.key === key)?.key ?? null;
  }
  if (q.type !== 'short') return null;
  // "a / b" là hai cách đúng, trừ khi câu có nhiều chỗ trống: khi đó mỗi vế điền một chỗ.
  return blanksIn(q.stem) > 1 ? v.replace(/\s*[/;]\s*/g, ', ') : v.replace(/\s+\/\s+/g, '; ');
}

const LONG: [RegExp, string][] = [
  [/\bwon't\b/g, 'will not'], [/\bcan't\b/g, 'can not'], [/\bcannot\b/g, 'can not'], [/\bshan't\b/g, 'shall not'], [/n't\b/g, ' not'],
  [/\bi'm\b/g, 'i am'], [/'re\b/g, ' are'], [/'ll\b/g, ' will'], [/'ve\b/g, ' have'], [/\blet's\b/g, 'let us'],
];
const cross = (list: string[], re: RegExp, make: (m: RegExpExecArray) => string[]): string[] => {
  let out = list;
  for (let i = 0; i < 6; i++) {
    let hit = false;
    out = out.flatMap(s => {
      const m = re.exec(s);
      if (!m) return [s];
      hit = true;
      return make(m).map(x => s.slice(0, m.index) + x + s.slice(m.index + m[0].length));
    });
    if (!hit || out.length > 128) break;
  }
  return out;
};
/** Mọi cách viết coi là như nhau: hoa thường, dấu câu, dạng rút gọn. Đáp án còn được mở "(that)" và "a/b". */
function forms(s: string, isKey: boolean): string[] {
  let list = [s.normalize('NFC').toLowerCase().replace(/[‘’ʼ`´]/g, "'")];
  if (isKey) {
    list = cross(list, /\(([^()]*)\)/, m => [m[1], ' ']);
    list = cross(list, /([^\s/,;.]+)\/([^\s/,;.]+)/, m => [m[1], m[2]]);
  }
  for (const [re, to] of LONG) list = list.map(x => x.replace(re, to));
  list = cross(list, /'(s|d)\b/, m => (m[1] === 's' ? [' is', ' has', '\u0001s'] : [' would', ' had']));
  return [...new Set(list.map(x => x.replace(/\u0001/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').replace(/(^| )'+|'+(?= |$)/g, '$1').replace(/\s+/g, ' ').trim()))].filter(Boolean);
}

/** Phần câu cho sẵn sau mũi tên: "→ I have ____" cho phép chỉ viết tiếp phần còn thiếu. */
export function starterOf(stem: string): string {
  const last = plain(stem.replace(/<\/p>|<br>/g, '\n')).length ? stem.replace(/<\/p>|<br>/g, '\n').split('\n').map(plain).filter(Boolean).pop()! : '';
  const m = /^(?:→|=>|⇒|->|➔|–>)\s*(.*)$/.exec(last);
  const head = (m ? m[1] : /_{3,}|…{2,}|\.{5,}/.test(last) && !/(?:_{3,}|…{2,}|\.{5,}).*\p{L}/u.test(last) ? last : '').replace(/(?:_{2,}|…+|\.{3,}).*$/s, '');
  return /\p{L}/u.test(head) ? head.trim() : '';
}

export function matchesEnglish(given: string, key: string, stem = ''): boolean {
  const start = starterOf(stem);
  const full = (list: string[]) => new Set(start ? [...list, ...list.flatMap(x => forms(start, false).map(h => `${h} ${x}`))] : list);
  const g = full(forms(given, false));
  return key.split(';').some(k => [...full(forms(k, true))].some(x => g.has(x)));
}

export interface TextEntry { roman: string | null; group: number; num: number; value: string }
const INT = /^\d{1,3}\s*[.):]?$/;
/** Đọc đáp án chữ: "4. beautiful 5. carefully", mỗi câu một dòng, hoặc bảng. */
export function readTextKey(blocks: Block[]): TextEntry[] {
  const out: TextEntry[] = [];
  let roman: string | null = null, group = 0, last = 0;
  const add = (num: number, value: string) => {
    if (num <= last) group++;
    last = num;
    out.push({ roman, group, num, value: value.replace(/^[\s:]+|[\s,;|]+$/g, '') });
  };
  for (const b of blocks) {
    if (b.table) {
      const rows = b.table.map(r => r.map(c => c.trim()));
      for (let i = 0; i < rows.length; i++) {
        const lead = INT.test(rows[i][0]) ? 0 : 1, heads = rows[i].slice(lead);
        if (heads.length > 1 && heads.every(c => INT.test(c)) && rows[i + 1]?.length === rows[i].length) {
          heads.forEach((n, k) => rows[i + 1][k + lead] && add(parseInt(n), rows[i + 1][k + lead]));
          i++;
        } else if (rows[i].length === 2 && INT.test(rows[i][0]) && rows[i][1]) add(parseInt(rows[i][0]), rows[i][1]);
      }
      continue;
    }
    let t = textOf(b.runs).replace(/(?:Question|Câu)\s*(?=\d)/gi, '')
      // Bản scan hay dính "5.C6.C" và đọc số La Mã sai ("VL.").
      .replace(/([.):]\s*[A-Z])(?=\d{1,3}\s*[.):])/g, '$1 ').replace(/^\s*(?=[IVXLHl|!]*[LHl|!])[IVXLHl|!]{1,6}\s*[.):]\s*(?=\d)/, '');
    const h = /^\s*(?:(?:PHẦN|PART|SECTION|Part|Section)\s+)?([IVX]{1,5})\s*(?:[.):–-]|$|(?=\s\d))\s*/.exec(t);
    if (h) { roman = h[1]; t = t.slice(h[0].length); last = 0; group++; }
    else if (isPartHead(t)) { roman = null; last = 0; group++; continue; }
    const marks: { n: number; at: number; end: number }[] = [];
    let prev = 0;
    for (const m of t.matchAll(/(^|[\s;,|])(\d{1,3})\s*(?:[.):]|[-–](?=\s*[A-Za-z(]))\s*(?=\S)(?<!\.(?=\d))/g)) {
      const n = Number(m[2]), at = m.index + m[1].length;
      if (t.slice(0, at).trim() && n !== prev + 1) continue;
      marks.push({ n, at, end: m.index + m[0].length });
      prev = n;
    }
    if (!marks.length && !b.brk && out.length && t.trim()) { out[out.length - 1].value += ' ' + t.trim(); continue; }
    marks.forEach((m, i) => add(m.n, t.slice(m.end, marks[i + 1]?.at)));
  }
  return out;
}
export const romanOf = (title: string) => [...plain(title).matchAll(/(?:^|\s)([IVX]{1,5})\s*[.):–-](?=\s|$)/g)].pop()?.[1] ?? /^\s*(?:PHẦN|PART|SECTION)\s+([IVX]{1,5})(?![\p{L}\d])/iu.exec(plain(title))?.[1] ?? null;
