"""Tạo public/samples/mau-soan-de.docx, file Word trống để soạn đề (cần python-docx 1.2+).

Số câu, A–D và a–d là đánh số tự động nhiều cấp, nên chép hay xoá câu không làm lệch số.
Hướng dẫn nằm trong chú thích (comment) của Word: web không đọc chú thích."""
import pathlib
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Pt

out = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'samples' / 'mau-soan-de.docx'
d = Document()
st = d.styles['Normal']
st.font.name, st.font.size = 'Times New Roman', Pt(12)
st.element.rPr.rFonts.set(qn('w:eastAsia'), 'Times New Roman')
st.paragraph_format.space_after = Pt(4)
s = d.sections[0]
s.page_width, s.page_height = Cm(21), Cm(29.7)
s.left_margin = s.right_margin = s.top_margin = s.bottom_margin = Cm(2)

num = d.part.numbering_part.element
for e in list(num): num.remove(e)
def lvl(i, fmt, text, left, hang):
    return (f'<w:lvl w:ilvl="{i}"><w:start w:val="1"/><w:numFmt w:val="{fmt}"/><w:suff w:val="space"/><w:lvlText w:val="{text}"/><w:lvlJc w:val="left"/>'
            f'<w:pPr><w:ind w:left="{left}" w:hanging="{hang}"/></w:pPr><w:rPr><w:b/></w:rPr></w:lvl>')
KINDS = {'mcq': ('upperLetter', '%2.'), 'tf': ('lowerLetter', '%2)'), 'short': None, 'essay': None, 'rubric': None}
ids = {k: i + 1 for i, k in enumerate(KINDS)}
for k, sub in KINDS.items():
    num.append(parse_xml(f'<w:abstractNum {nsdecls("w")} w:abstractNumId="{ids[k]}"><w:multiLevelType w:val="multilevel"/>'
                         + lvl(0, 'decimal', 'Câu %1.', 0, 0) + (lvl(1, *sub, 567, 283) if sub else '') + '</w:abstractNum>'))
for i in ids.values():
    num.append(parse_xml(f'<w:num {nsdecls("w")} w:numId="{i}"><w:abstractNumId w:val="{i}"/></w:num>'))

def para(text='', bold=False, italic=False, center=False, kind=None, level=0):
    p = d.add_paragraph()
    r = p.add_run(text); r.bold = bold or None; r.italic = italic or None
    if center: p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if kind:
        n = p._p.get_or_add_pPr().get_or_add_numPr()
        n.get_or_add_ilvl().val = level; n.get_or_add_numId().val = ids[kind]
        if level == 0: p.paragraph_format.space_before = Pt(8); p.paragraph_format.keep_with_next = True
    return p
def part(head, rest):
    p = para(head, bold=True); p.paragraph_format.space_before = Pt(14); p.paragraph_format.keep_with_next = True
    p.add_run(' ' + rest)
    return p
def note(p, text): d.add_comment(p.runs, text=text, author='Real Exam', initials='RE')
def table(rows, widths):
    t = d.add_table(rows=len(rows), cols=len(rows[0])); t.style = 'Table Grid'; t.autofit = False
    for c, w in zip(t.columns, widths): c.width = Cm(w)
    for r, row in zip(t.rows, rows):
        r.height = Cm(.65)
        for c, v, w in zip(r.cells, row, widths):
            c.width = Cm(w); c.paragraphs[0].paragraph_format.space_after = Pt(0)
            c.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
            c.paragraphs[0].add_run(v).bold = v != '' or None
    para()

para('[TÊN TRƯỜNG HOẶC ĐƠN VỊ]', center=True)
p = para('ĐỀ KIỂM TRA [TÊN MÔN, LỚP]', bold=True, center=True)
note(p, 'Thay các chỗ trong ngoặc vuông [ ] bằng nội dung của bạn. Chú thích bên lề không hiện trên web, cứ để nguyên.')
p = para('Thời gian làm bài: 45 phút', italic=True, center=True)
note(p, 'Sửa số phút. Web lấy số này để đặt đồng hồ.')

p = part('PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn (3,0 điểm).', 'Mỗi câu hỏi thí sinh chỉ chọn một phương án.')
note(p, 'Số điểm trong ngoặc là điểm của cả phần, chia đều cho các câu. Muốn mỗi câu điểm khác nhau thì ghi (0,5 điểm) ở đầu từng câu.\n'
        'Không dùng phần nào thì xoá cả phần đó, giữ nguyên tên các phần còn lại.')
for i in range(12):
    p = para('[Nội dung câu hỏi]', kind='mcq')
    if i == 0: note(p, 'Chữ “Câu 1.” và A, B, C, D do Word tự đánh số, đừng gõ lại.\n'
                       'Thêm câu: chép cả câu cùng 4 phương án rồi dán xuống dưới. Bớt câu: xoá cả câu, kể cả số.\n'
                       'Hình và bảng: chèn thành dòng riêng ngay dưới câu hỏi, để hình ở kiểu In Line with Text.\n'
                       'Công thức: dùng Insert > Equation của Word, không dùng MathType.')
    for k in 'ABCD': para(f'[Phương án {k}]', kind='mcq', level=1)

p = part('PHẦN II. Câu trắc nghiệm đúng sai (2,0 điểm).', 'Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.')
note(p, 'Mỗi câu có đúng 4 ý. Đúng 1, 2, 3, 4 ý được 10%, 25%, 50%, 100% điểm của câu. Có thể đổi thang này trên web khi soát đề.')
for _ in range(2):
    para('[Nội dung câu hỏi]', kind='tf')
    for k in 'abcd': para(f'[Nội dung ý {k}]', kind='tf', level=1)

p = part('PHẦN III. Câu trắc nghiệm trả lời ngắn (2,0 điểm).', 'Thí sinh ghi kết quả vào ô trả lời.')
note(p, 'Nên hỏi câu có đáp án là một con số. Ghi rõ đơn vị và cách làm tròn trong câu hỏi.')
for _ in range(4): para('[Nội dung câu hỏi]', kind='short')

p = part('PHẦN IV. Tự luận (3,0 điểm).', '')
for i, pt in enumerate(('1,0', '1,0', '1,0')):
    p = para(f'({pt} điểm) [Nội dung câu hỏi]', kind='essay')
    if i == 0: note(p, 'Giữ điểm từng câu ở ngay đầu câu, dạng (1,0 điểm).')

p = para('------ HẾT ------', center=True); p.paragraph_format.space_before = Pt(14)
note(p, 'Giữ dòng này. Mọi thứ phía dưới là đáp án và bị ẩn khi làm bài.')

p = para('ĐÁP ÁN', bold=True, center=True); p.paragraph_format.page_break_before = True
note(p, 'Điền vào ô trống. Ô thừa cứ để trống. Chưa có đáp án thì bỏ trống hết rồi nhập trên web sau.')
para('PHẦN I', bold=True)
rows = []
for a in range(1, 41, 10): rows += [['Câu', *map(str, range(a, a + 10))], ['Đáp án'] + [''] * 10]
table(rows, [2] + [1.45] * 10)
p = para('PHẦN II', bold=True); note(p, 'Ghi Đ hoặc S vào từng ý.')
table([['Câu', 'a', 'b', 'c', 'd']] + [[str(i), '', '', '', ''] for i in range(1, 9)], [2] + [2] * 4)
p = para('PHẦN III', bold=True); note(p, 'Chỉ ghi số, ví dụ 12,5 hoặc -3. Không ghi đơn vị.')
rows = []
for a in range(1, 13, 6): rows += [['Câu', *map(str, range(a, a + 6))], ['Đáp án'] + [''] * 6]
table(rows, [2] + [2.4] * 6)
p = para('PHẦN IV. TỰ LUẬN', bold=True); note(p, 'Ghi lời giải và điểm từng bước để người chấm đối chiếu.')
for _ in range(3): para('[Hướng dẫn chấm]', kind='rubric')

d.core_properties.title = 'Mẫu soạn đề Real Exam'; d.core_properties.author = 'Real Exam'; d.core_properties.comments = ''
d.save(out)
