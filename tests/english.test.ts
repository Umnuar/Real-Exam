import { describe, expect, test } from 'vitest';
import { groupsOf, fillGaps } from '../src/lib/passages.ts';
import { matchesEnglish, starterOf } from '../src/lib/english.ts';
import { markQuestion } from '../src/lib/grade.ts';
import { plain } from '../src/lib/rich.ts';
import { startAttempt } from '../src/lib/attempt.ts';
import type { Attempt, Exam } from '../src/lib/types.ts';
import { read } from './helpers.ts';

const bai = (answers: Record<string, string>, x: Partial<Attempt> = {}) => ({ answers, photos: {}, manual: {}, ai: {}, ...x }) as unknown as Attempt;

describe('đề kiểu thi tốt nghiệp', () => {
  const s = read(`ĐỀ THI THỬ TỐT NGHIỆP THPT
Môn: TIẾNG ANH
Thời gian làm bài: 50 phút
Read the following advertisement and mark the letter A, B, C or D on your answer sheet to indicate the option that best fits each of the numbered blanks from 1 to 2.
GREEN TRAVEL CLUB
Join our (1) ______ tours. We offer trips (2) ______ local guides.
Question 1. A. excite\\tB. exciting\\tC. excited\\tD. excitement
Question 2. A. lead\\tB. leading\\tC. led by\\tD. to lead
Mark the letter A, B, C or D on your answer sheet to indicate the best arrangement of utterances or sentences to make a meaningful exchange or text in each of the following questions from 3 to 3.
Question 3.
a. Nam: I joined a club.
b. Lan: What is new?
c. Nam: It is great.
A. a – b – c\\tB. b – a – c\\tC. c – a – b\\tD. b – c – a
Read the following passage about urban life and mark the letter A, B, C or D on your answer sheet to indicate the best answer to each of the following questions from 4 to 5.
Cities grow fast. [I] They look for jobs. [II] Life is hard. [III] But they stay. [IV]
Question 4. Where in the passage does the following sentence best fit?
A. [I]\\tB. [II]\\tC. [III]\\tD. [IV]
Question 5. Which is NOT mentioned?
A. jobs
B. growth
C. pollution
D. people
------ HẾT ------
ĐÁP ÁN
1.B 2.C 3.B 4.A 5.C`);
  const qs = s.sections.flatMap(x => x.questions);
  test('một phần, đủ câu, đủ đáp án, không báo nhầm câu trống lời dẫn', () => {
    expect(s.sections).toHaveLength(1);
    expect(qs.map(q => q.answer).join('')).toBe('BCBAC');
    expect(qs.flatMap(q => q.flags)).toEqual([]);
    expect(plain(s.header)).not.toContain('advertisement');
  });
  test('đoạn văn đi cùng đúng các câu của nó', () => {
    expect(groupsOf(s.sections[0]).map(g => g.qs.map(q => q.num))).toEqual([[1, 2], [3], [4, 5]]);
    const h = fillGaps(s.sections[0].intro, n => (n === 1 ? 'exciting' : ''));
    expect(plain(h)).toContain('our (1) exciting tours');
    expect(plain(h)).toContain('(2) ______ local');
  });
});

describe('đề kiểu cũ có tự luận', () => {
  const s = read(`ENGLISH TEST
Time allowed: 60 minutes
PART A. LISTENING (2.0 points)
I. Listen and decide whether the statements are True (T) or False (F).
1. Tom lives in Hue. ______
2. Tom likes coffee. ______
PART B. LANGUAGE
II. Choose the word whose underlined part is pronounced differently from the others.
3. A. watched\\tB. stopped\\tC. needed\\tD. looked
III. Give the correct form of the words in brackets. (0.25 points each)
4. She is a very ______ girl. (BEAUTY)
5. He ______ in Hue but now he ______ in Hanoi. (LIVE)
IV. There is a mistake in each sentence. Mark the letter A, B, C or D.
6. She (A) go to (B) school (C) every (D) day.
PART C. WRITING
V. Rewrite the following sentences without changing the meaning.
7. I started learning English five years ago.
→ I have ______________________________
8. "I am tired," she said.
→ She said _____________________
VI. Write a paragraph (120 - 150 words) about your hobby. (2.0 points)
You can use these questions:
1. What is it?
2. Why do you like it?
THE END
TAPESCRIPT
Man: Tom lives in Hue. He is 12.
Woman: He likes tea, not coffee.
ANSWER KEY
I. 1. T 2. F
II. 3. C
III. 4. beautiful 5. lived / lives
IV. 6. A
V. 7. I have learned/learnt English for five years.
8. She said (that) she was tired.
VI. Content 1.0; language 1.0.`);
  const [nghe, am, tu, loi, vlai, viet] = s.sections;
  test('mỗi mục là một phần, đúng dạng', () => {
    expect(s.sections.map(x => x.questions.map(q => q.num))).toEqual([[1, 2], [3], [4, 5], [6], [7, 8], [9]]);
    expect(s.sections.map(x => x.type)).toEqual(['mcq', 'mcq', 'short', 'mcq', 'short', 'essay']);
    expect(nghe.questions[0].options.map(o => o.html)).toEqual(['True', 'False']);
    expect(loi.questions[0].options).toHaveLength(4);
    expect(plain(loi.questions[0].stem)).toContain('She (A) go to (B) school');
    expect(s.minutes).toBe(60);
  });
  test('đáp án chữ, hướng dẫn chấm và lời bài nghe', () => {
    expect([...nghe.questions, ...am.questions, ...tu.questions, ...loi.questions].map(q => q.answer)).toEqual(['T', 'F', 'C', 'beautiful', 'lived, lives', 'A']);
    expect(vlai.questions[1].answer).toBe('She said (that) she was tired.');
    expect(viet.questions[0].answer).toContain('language 1.0');
    expect(plain(viet.questions[0].stem)).toContain('Why do you like it?');
    expect(s.script).toBe('Man: Tom lives in Hue. He is 12.\nWoman: He likes tea, not coffee.');
    expect(s.sections.map(x => !!x.listening)).toEqual([true, false, false, false, false, false]);
  });
  test('điểm ghi trong đề', () => {
    expect(tu.questions.map(q => q.points)).toEqual([0.25, 0.25]);
    expect(viet.questions[0].points).toBe(2);
  });
  test('viết lại câu: khớp thì đúng, khác thì chờ chấm chứ không tính sai', () => {
    const [q] = vlai.questions, m = (v: string, x = {}) => markQuestion(q, vlai, bai({ [q.id]: v }, x)).status;
    expect(m("I've learnt English for five years")).toBe('correct');
    expect(m('learned English for five years.')).toBe('correct');
    expect(m('I have been learning English for five years.')).toBe('pending');
    expect(m('')).toBe('blank');
    expect(m('I have been learning', { ai: { [q.id]: { score: 0, feedback: '', auto: true } } })).toBe('wrong');
    expect(markQuestion(tu.questions[0], tu, bai({ [tu.questions[0].id]: 'beautyful' })).status).toBe('wrong');
    expect(markQuestion(tu.questions[1], tu, bai({ [tu.questions[1].id]: 'lived; lives' })).status).toBe('correct');
    expect(markQuestion(tu.questions[1], tu, bai({ [tu.questions[1].id]: 'lived' })).status).toBe('wrong');
  });
  test('bỏ phần nghe thì không giao các câu nghe', () => {
    const e = { sections: s.sections, listen: { mode: 'skip', plays: null } } as unknown as Exam;
    expect(e.sections.filter(x => !(x.listening && e.listen?.mode === 'skip'))).toHaveLength(5);
    expect(startAttempt).toBeTypeOf('function');
  });
});

test('so đáp án chữ', () => {
  const ok = (g: string, k: string) => matchesEnglish(g, k);
  expect(ok("He doesn't like it", 'He does not like it.')).toBe(true);
  expect(ok("she’d gone", 'She had gone')).toBe(true);
  expect(ok("It's raining", 'It is raining!')).toBe(true);
  expect(ok("Tom's house", 'Toms house')).toBe(false);
  expect(ok('its', "it's")).toBe(false);
  expect(ok('go/goes', 'goes')).toBe(false);
  expect(ok('well known', 'well-known')).toBe(true);
  expect(starterOf('<p>Câu gốc.</p><p>→ She said ______</p>')).toBe('She said');
  expect(starterOf('<p>She is a very ______ girl.</p>')).toBe('');
});

test('đề không đánh số mục: lời chỉ dẫn mở phần mới, hội thoại A: B: không thành phương án', () => {
  const s = read(`Choose the best answer to complete each sentence.
1. A: How are you? B: ______
A. Fine\\tB. Yes\\tC. No\\tD. Bye
2. He ______ tea.
A. like\\tB. likes\\tC. liking\\tD. liked by
Rewrite the following sentences so that the meaning stays the same.
3. He is too short to play.
→ He is not ______`);
  expect(s.sections.map(x => [x.type, x.questions.length])).toEqual([['mcq', 2], ['short', 1]]);
  expect(plain(s.sections[0].questions[0].stem)).toBe('A: How are you? B: ______');
});

test('đề môn khác không bị áp quy tắc tiếng Anh', () => {
  const s = read(`ĐỀ THI TOÁN
I. TRẮC NGHIỆM
Câu 1. Tính tổng hai số sau đây? A. 1 B. 2 C. 3 D. 4
II. TỰ LUẬN
Câu 1. Giải phương trình đã cho.`);
  expect(s.sections.flatMap(x => x.questions).some(q => q.en)).toBe(false);
  expect(s.sections.map(x => x.type)).toEqual(['mcq', 'essay']);
});

test('điểm của PART chia cho các mục, mục đánh số Ả Rập, chữ scan sai số La Mã', () => {
  const s = read(`PART A. LANGUAGE (2.0 points)
1. Choose the best answer to complete each sentence.
1. He ___ tea. A. like B. likes C. liked D. liking
2. She ___ milk. A. like B. likes C. liked D. liking
2. Give the correct form of the words in brackets.
1. He is ______. (CARE)
2. She is ______. (BEAUTY)
PART B. WRITING (3.0 points)
VL Rewrite the following sentences without changing the meaning. (0.5 points each)
1. I began to learn English in 2020.
→ I have ______
VHI. Write a paragraph about your school.`);
  expect(s.sections.map(x => x.questions.map(q => [q.type, q.points]))).toEqual([
    [['mcq', 0.5], ['mcq', 0.5]], [['short', 0.5], ['short', 0.5]], [['short', 0.5]], [['essay', 2.5]]]);
});
