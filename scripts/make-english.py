"""Tạo đề mẫu tiếng Anh .docx (cần python-docx). Nội dung tự soạn, đủ các dạng web xử lý riêng."""
import pathlib, re, sys
from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH as AL

T = '''=TRƯỜNG THPT REAL EXAM (ĐỀ MẪU)
=**ĐỀ KIỂM TRA MẪU MÔN TIẾNG ANH**
=*Thời gian làm bài: 60 phút*
**PART A. LISTENING (1.0 point)**
**I. Listen to the conversation and decide whether the statements are True (T) or False (F).**
1. Mai joined the school garden club last month.
2. The club meets on Friday afternoons.
3. Ben is allergic to flowers.
4. They agree to meet at the library.
**PART B. LANGUAGE (2.0 points)**
**II. Choose the word whose underlined part is pronounced differently from the others.**
5. A. wash_ed_|B. stopp_ed_|C. need_ed_|D. look_ed_
6. A. h_ea_d|B. br_ea_d|C. gr_ea_t|D. d_ea_d
**III. Give the correct form of the words in brackets.**
7. The view from the top of the hill is ______. (BEAUTY)
8. You should drive more ______ in the rain. (CARE)
**IV. Mark the letter A, B, C or D to indicate the mistake in each sentence.**
9. My sister (A) _go_ to school (B) _by_ bike (C) _every_ day (D) _except_ Sunday.
**PART C. READING (3.0 points)**
**V. Read the following advertisement and choose the best answer to fill in each blank from 10 to 12.**
=**GREEN HANDS CLUB**
Do you want to make your street a better place? Green Hands is looking for young people who are (10) ______ in nature. Every Saturday morning we plant trees, clean the river bank and teach children how to recycle. You do not need any experience because our team leaders will show you (11) ______ to do. All tools are free, and lunch is provided. If you would like to join us, please fill in the form on our website (12) ______ the end of this month. We hope to see you soon!
10. A. interest|B. interested|C. interesting|D. interests
11. A. what|B. who|C. which|D. where
12. A. since|B. until|C. by|D. during
**VI. Read the following passage and choose the correct answer to each of the questions from 13 to 15.**
Twenty years ago, the small town of Hoa Binh Lake had only one narrow road and very few shops. Most families grew rice, and young people often left to look for work in the city. **[I]** Then a group of neighbours decided to open their homes to visitors. **[II]** At first, only a handful of travellers came, and some villagers thought the idea would fail. **[III]** The guests enjoyed cooking with their hosts, walking through the fields and listening to old stories at night. They told their friends, and the number of visitors grew every year. **[IV]** Today, many of those who once moved away have come back to run small guest houses. The road is wider, the school has a new library, and the rice fields are still there.
13. The word "They" in the passage refers to ______.
A. the villagers|B. the guests|C. the hosts|D. the stories
14. Where in the passage does the following sentence best fit? "However, those first visitors loved their stay."
A. [I]|B. [II]|C. [III]|D. [IV]
15. Which of the following is NOT mentioned as a change in the town?
A. a wider road
B. a new library
C. a new hospital
D. small guest houses
**PART D. WRITING (4.0 points)**
**VII. Rewrite the following sentences without changing the meaning. (0.5 points each)**
16. I started learning English five years ago.
→ I have ____________________________
17. "I am tired," she said.
→ She said ____________________________
**VIII. Write a paragraph (120 - 150 words) about a club you would like to join. (3.0 points)**
You can use the following ideas:
- What the club does
- Why you want to join it
=**THE END**
#
=**TAPESCRIPT**
Ben: Hi Mai, what are you carrying?
Mai: Some young plants. I joined the school garden club last week.
Ben: That sounds fun. When do you meet?
Mai: Every Friday afternoon, after class. Why don't you come with me?
Ben: I would love to, but flowers make me sneeze all day. I am allergic to them.
Mai: Oh dear! Then you could help us make signs indoors.
Ben: Great idea. Shall we meet at the library this Friday?
Mai: Yes, see you there at four o'clock.
=**ANSWER KEY**
I. 1. F  2. T  3. T  4. T
II. 5. C  6. C
III. 7. beautiful  8. carefully
IV. 9. A
V. 10. B  11. A  12. C
VI. 13. B  14. C  15. C
VII. 16. I have learned/learnt English for five years.
17. She said (that) she was tired.
VIII. Content: 1.0; organisation: 0.5; vocabulary: 0.75; grammar: 0.75.'''

d = Document()
st = d.styles['Normal']; st.font.name = 'Times New Roman'; st.font.size = Pt(12); st.paragraph_format.space_after = Pt(4)
for line in T.split('\n'):
    if line == '#': d.add_page_break(); continue
    p = d.add_paragraph()
    if line[0] == '=': p.alignment = AL.CENTER; line = line[1:]
    for i, part in enumerate(line.split('|')):
        if i: p.add_run('\t')
        for t in re.split(r'(\*\*.+?\*\*|\*.+?\*|(?<!_)_[A-Za-z]+_(?!_))', part):
            if not t: continue
            r = p.add_run(t.strip('*') if t[0] == '*' else t.strip('_') if re.fullmatch(r'_[A-Za-z]+_', t) else t)
            r.bold = t.startswith('**') or None; r.italic = (t[0] == '*' and not t.startswith('**')) or None
            r.underline = bool(re.fullmatch(r'_[A-Za-z]+_', t)) or None
    if '|' in line:
        for x in (4, 8, 12): p.paragraph_format.tab_stops.add_tab_stop(Pt(x * 28.35))
d.save(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent / 'public/samples/de-mau-tieng-anh.docx')
