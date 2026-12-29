"""Tạo public/samples/mau-soan-de-tieng-anh.docx, file Word trống để soạn đề tiếng Anh (cần python-docx 1.2+).

Mỗi mục I, II, III đánh số câu lại từ 1 và đáp án khớp theo số La Mã, nên thêm bớt câu hay xoá cả mục không làm lệch đáp án."""
import pathlib
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Pt

out = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'samples' / 'mau-soan-de-tieng-anh.docx'
d = Document()
st = d.styles['Normal']
st.font.name, st.font.size = 'Times New Roman', Pt(12)
st.element.rPr.rFonts.set(qn('w:eastAsia'), 'Times New Roman')
st.paragraph_format.space_after = Pt(4)
s = d.sections[0]
s.page_width, s.page_height = Cm(21), Cm(29.7)
s.left_margin = s.right_margin = s.top_margin = s.bottom_margin = Cm(2)

SECS = 9
num = d.part.numbering_part.element
for e in list(num): num.remove(e)
def lvl(i, fmt, text, left, hang):
    return (f'<w:lvl w:ilvl="{i}"><w:start w:val="1"/><w:numFmt w:val="{fmt}"/><w:suff w:val="space"/><w:lvlText w:val="{text}"/><w:lvlJc w:val="left"/>'
            f'<w:pPr><w:ind w:left="{left}" w:hanging="{hang}"/></w:pPr><w:rPr><w:b/></w:rPr></w:lvl>')
for i in range(1, SECS + 1):
    num.append(parse_xml(f'<w:abstractNum {nsdecls("w")} w:abstractNumId="{i}"><w:multiLevelType w:val="multilevel"/>'
                         + lvl(0, 'decimal', '%1.', 0, 0) + lvl(1, 'upperLetter', '%2.', 567, 283) + '</w:abstractNum>'))
for i in range(1, SECS + 1):
    num.append(parse_xml(f'<w:num {nsdecls("w")} w:numId="{i}"><w:abstractNumId w:val="{i}"/></w:num>'))

def para(text='', bold=False, italic=False, center=False, sec=0, level=0):
    p = d.add_paragraph()
    r = p.add_run(text); r.bold = bold or None; r.italic = italic or None
    if center: p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if sec:
        n = p._p.get_or_add_pPr().get_or_add_numPr()
        n.get_or_add_ilvl().val = level; n.get_or_add_numId().val = sec
        if level == 0: p.paragraph_format.space_before = Pt(6)
    return p
def note(p, text): d.add_comment(p.runs, text=text, author='Real Exam', initials='RE')
def head(text, gap=10):
    p = para(text, bold=True); p.paragraph_format.space_before = Pt(gap); p.paragraph_format.keep_with_next = True
    return p
def mcq(sec, n, stem='[Question]', opts='ABCD', word='[Option {}]'):
    for _ in range(n):
        if stem: para(stem, sec=sec).paragraph_format.keep_with_next = True
        else:
            p = para('A. {}\tB. {}\tC. {}\tD. {}'.replace('{}', '[Word]') if word == '[Word]' else '\t'.join(f'{k}. [Option {k}]' for k in opts), sec=sec)
            for x in (4.5, 8.5, 12.5): p.paragraph_format.tab_stops.add_tab_stop(Cm(x))
        if stem:
            for k in opts: para(word.format(k), sec=sec, level=1)
def cells(n):
    t = d.add_table(rows=2, cols=n + 1); t.style = 'Table Grid'; t.autofit = False
    for i, c in enumerate(t.columns): c.width = Cm(2.4 if i == 0 else 1.35)
    for r, row in zip(t.rows, (['Question', *map(str, range(1, n + 1))], ['Answer'] + [''] * n)):
        r.height = Cm(.65)
        for i, (c, v) in enumerate(zip(r.cells, row)):
            c.width = Cm(2.4 if i == 0 else 1.35); c.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
            c.paragraphs[0].paragraph_format.space_after = Pt(0); c.paragraphs[0].add_run(v).bold = v != '' or None
def rows(n):
    t = d.add_table(rows=n, cols=2); t.style = 'Table Grid'; t.autofit = False
    t.columns[0].width, t.columns[1].width = Cm(1.5), Cm(14.4)
    for i, r in enumerate(t.rows):
        for c, v, w in zip(r.cells, (str(i + 1), ''), (1.5, 14.4)):
            c.width = Cm(w); c.paragraphs[0].paragraph_format.space_after = Pt(0); c.paragraphs[0].add_run(v)

para('[SCHOOL NAME]', center=True)
p = para('ENGLISH TEST [CLASS]', bold=True, center=True)
note(p, 'Thay các chỗ trong ngoặc vuông [ ] bằng nội dung của bạn. Chú thích bên lề không hiện trên web, cứ để nguyên.')
p = para('Time allowed: 60 minutes', italic=True, center=True); note(p, 'Sửa số phút. Web lấy số này để đặt đồng hồ.')

p = head('PART A. LISTENING (2.0 points)', 14)
note(p, 'Số điểm trong ngoặc là điểm của cả PART, chia đều cho các câu. Không có phần nghe thì xoá cả PART A và mục TAPESCRIPT ở cuối.')
p = head('I. Listen to the conversation and decide whether the statements are True (T) or False (F).')
note(p, 'Giữ số La Mã đầu mỗi mục vì đáp án khớp theo số này. Không dùng mục nào thì xoá cả mục, không cần đánh lại số.\n'
        'Số 1, 2, 3 và A, B, C, D do Word tự đánh, đừng gõ lại. Thêm câu: chép cả câu rồi dán xuống dưới.')
for _ in range(4): para('[Statement]', sec=1)
head('II. Listen again and choose the best answer A, B or C.')
mcq(2, 4, opts='ABC')

head('PART B. LANGUAGE (2.5 points)', 14)
p = head('III. Choose the word whose underlined part is pronounced differently from the others.')
note(p, 'Gạch chân phần cần so sánh bằng Ctrl+U. Web giữ nguyên gạch chân và không coi đó là đáp án.')
mcq(3, 2, stem=None, word='[Word]')
p = head('IV. Choose the best answer A, B, C or D to complete each sentence.')
note(p, 'Chỗ trống gõ bằng dấu gạch dưới: ______')
mcq(4, 4)
p = head('V. Give the correct form of the words in brackets.')
note(p, 'Ví dụ: The view is ______. (BEAUTY)')
for _ in range(4): para('[Sentence]', sec=5)

head('PART C. READING (2.5 points)', 14)
p = head('VI. Read the following passage and choose the best answer to fill in each blank.')
note(p, 'Trong đoạn văn, ghi chỗ trống dạng (1) ______, (2) ______. Web nối từng chỗ trống với câu cùng số.')
para('[Passage]'); mcq(6, 5, stem=None)
p = head('VII. Read the following passage and choose the correct answer to each question.')
note(p, 'Đoạn văn dài được ghim cạnh câu hỏi khi làm bài.')
para('[Passage]'); mcq(7, 5)

head('PART D. WRITING (3.0 points)', 14)
p = head('VIII. Rewrite the following sentences without changing the meaning. (0.25 points each)')
note(p, 'Dòng dưới mỗi câu bắt đầu bằng → và phần cho sẵn, ví dụ: → I have ____________. Không cho sẵn thì xoá dòng đó.')
for _ in range(4): para('[Sentence]', sec=8); para('→ ____________________________')
p = head('IX. Write a paragraph (120 - 150 words) about the following topic. (2.0 points)')
note(p, 'Mục này là một bài viết duy nhất. Web đếm số từ và AI chấm tạm.')
para('[Topic]')

p = para('THE END', bold=True, center=True); p.paragraph_format.space_before = Pt(14)
note(p, 'Giữ dòng này. Mọi thứ phía dưới bị ẩn khi làm bài.')
p = para('TAPESCRIPT', bold=True, center=True); p.paragraph_format.page_break_before = True
note(p, 'Lời bài nghe. Mỗi lượt nói một dòng, bắt đầu bằng Man:, Woman: hoặc tên người nói. Khi soát đề, web đọc lời này hoặc tạo file MP3 bằng giọng AI.\n'
        'Bài nghe nhiều đoạn thì ghi Conversation 1, Conversation 2 thành dòng riêng.')
para('Woman: [Transcript]'); para('Man: [Transcript]')
p = para('ANSWER KEY', bold=True, center=True); p.paragraph_format.space_before = Pt(14)
note(p, 'Điền vào ô trống. Ô thừa cứ để trống. Chưa có đáp án thì nhập trên web sau.')
p = head('I.', 8); note(p, 'Ghi T hoặc F.'); cells(10)
head('II.', 8); cells(10)
head('III.', 8); cells(10)
head('IV.', 8); cells(10)
p = head('V.', 8); note(p, 'Nhiều cách đúng thì ghi: colour / color. Chữ có hay không đều đúng thì để trong ngoặc tròn: (that).'); rows(8)
head('VI.', 8); cells(10)
head('VII.', 8); cells(10)
p = head('VIII.', 8); note(p, 'Ghi cả câu. Nhiều cách đúng thì ngăn bằng dấu gạch chéo có cách hai bên: câu 1 / câu 2. Bài làm khác đáp án sẽ chờ AI hoặc người chấm.'); rows(8)
p = head('IX.', 8); note(p, 'Ghi tiêu chí chấm, ví dụ: Content 0.75; organisation 0.25; vocabulary 0.5; grammar 0.5.')
para('[Marking guide]')

d.core_properties.title = 'Mẫu soạn đề tiếng Anh Real Exam'; d.core_properties.author = 'Real Exam'; d.core_properties.comments = ''
d.save(out)
