"""Tạo đề mẫu .docx và .pdf (cần pandoc, playwright, python-docx, matplotlib)."""
import subprocess, pathlib, sys
from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn

root = pathlib.Path(__file__).resolve().parent.parent
tmp = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/real-exam-samples'); tmp.mkdir(parents=True, exist_ok=True)
out = root / 'public' / 'samples'; out.mkdir(parents=True, exist_ok=True)

import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt, numpy as np
f, a = plt.subplots(figsize=(3, 2.4), dpi=160)
x = np.linspace(-2.1, 2.1, 200); a.plot(x, x**3 - 3*x, 'k')
a.spines[['left', 'bottom']].set_position('zero'); a.spines[['right', 'top']].set_visible(False)
a.set_xticks([-1, 1]); a.set_yticks([-2, 2]); a.grid(True, ls=':', lw=.6); f.savefig(tmp / 'dothi.png', bbox_inches='tight')

md = r'''
SỞ GIÁO DỤC VÀ ĐÀO TẠO (ĐỀ MẪU CỦA REAL EXAM)

**ĐỀ KIỂM TRA MẪU MÔN TOÁN 12**

*Thời gian làm bài: 45 phút, không kể thời gian phát đề*

**PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn (1,5 điểm).** Thí sinh trả lời từ câu 1 đến câu 6. Mỗi câu hỏi thí sinh chỉ chọn một phương án.

**Câu 1.** Đạo hàm của hàm số $y = x^3 - 3x$ là

**A.** $y' = 3x^2 - 3$. **B.** $y' = 3x^2$. **C.** $y' = x^2 - 3$. **D.** $y' = 3x - 3$.

**Câu 2.** Cho hàm số $y = f(x)$ có đồ thị như hình vẽ dưới đây.

![](dothi.png){width=2.4in}

Giá trị cực đại của hàm số đã cho bằng

**A.** $-1$. **B.** $1$. **C.** $2$. **D.** $-2$.

**Câu 3.** Tích phân $\int_0^1 \frac{2x}{x^2+1}\,dx$ bằng

**A.** $\ln 2$. **B.** $2\ln 2$. **C.** $\frac{1}{2}\ln 2$. **D.** $1$.

**Câu 4.** Thống kê thời gian tự học trong một ngày của 40 học sinh được cho ở bảng sau.

| Thời gian (phút) | [0; 30) | [30; 60) | [60; 90) | [90; 120) |
|---|---|---|---|---|
| Số học sinh | 6 | 14 | 12 | 8 |

Khoảng biến thiên của mẫu số liệu ghép nhóm trên bằng

**A.** 30 phút.

**B.** 90 phút.

**C.** 120 phút.

**D.** 14 phút.

**Câu 5.** Nghiệm của phương trình $2^{x} = 8$ là

**A.** $x = 2$. **B.** $x = 3$. **C.** $x = 4$. **D.** $x = \sqrt{8}$.

**Câu 6.** Trong không gian $Oxyz$, véctơ pháp tuyến của mặt phẳng $(P): x - 2y + 3z - 1 = 0$ là

**A.** $(1; 2; 3)$. **B.** $(1; -2; 3)$. **C.** $(1; -2; -1)$. **D.** $(-2; 3; -1)$.

**PHẦN II. Câu trắc nghiệm đúng sai (2 điểm).** Thí sinh trả lời từ câu 1 đến câu 2. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.

**Câu 1.** Cho hàm số $f(x) = x^3 - 3x + 1$.

**a)** Hàm số có hai điểm cực trị.

**b)** Hàm số đồng biến trên khoảng $(-1; 1)$.

**c)** Đồ thị hàm số cắt trục tung tại điểm $(0; 1)$.

**d)** Giá trị lớn nhất của hàm số trên đoạn $[0; 2]$ bằng $3$.

**Câu 2.** Một hộp có 5 viên bi đỏ và 3 viên bi xanh. Lấy ngẫu nhiên đồng thời 2 viên bi.

**a)** Số cách lấy 2 viên bi là 28.

**b)** Xác suất lấy được 2 viên bi đỏ là $\frac{5}{14}$.

**c)** Xác suất lấy được 2 viên bi xanh là $\frac{3}{14}$.

**d)** Xác suất lấy được 2 viên bi khác màu là $\frac{15}{28}$.

**PHẦN III. Câu trắc nghiệm trả lời ngắn (1,5 điểm).** Thí sinh trả lời từ câu 1 đến câu 3.

**Câu 1.** Một vật chuyển động có quãng đường $s(t) = t^3 - 3t^2 + 9t$ (mét), $t$ tính bằng giây. Vận tốc nhỏ nhất của vật là bao nhiêu mét trên giây?

**Câu 2.** Khoảng cách từ điểm $M(1; 2; 3)$ đến mặt phẳng $(Q): 2x - y + 2z + 3 = 0$ bằng bao nhiêu?

**Câu 3.** Cho $\log_2 a = 1{,}5$. Tính $\log_2 (4a^2)$.

**PHẦN IV. Tự luận (5 điểm).**

**Câu 1.** (3,0 điểm) Khảo sát sự biến thiên và vẽ đồ thị của hàm số $y = \frac{x+1}{x-1}$.

**Câu 2.** (2,0 điểm) Một tấm bìa hình vuông cạnh 12 cm. Người ta cắt ở bốn góc bốn hình vuông bằng nhau rồi gập lại thành hộp không nắp. Tìm cạnh hình vuông bị cắt để thể tích hộp lớn nhất.

------ HẾT ------

*Thí sinh không được sử dụng tài liệu. Giám thị không giải thích gì thêm.*

**ĐÁP ÁN**

**PHẦN I**

| Câu | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Đáp án | A | C | A | C | B | B |

**PHẦN II**

| Câu | a | b | c | d |
|---|---|---|---|---|
| 1 | Đ | S | Đ | Đ |
| 2 | Đ | Đ | S | Đ |

**PHẦN III**

| Câu | 1 | 2 | 3 |
|---|---|---|---|
| Đáp án | 6 | 3 | 5 |

**PHẦN IV. TỰ LUẬN**

**Câu 1.** Tập xác định và đạo hàm $y' = -2/(x-1)^2$ (1,0 điểm); tiệm cận, bảng biến thiên (1,0 điểm); đồ thị (1,0 điểm).

**Câu 2.** Lập $V(x) = x(12 - 2x)^2$ với $0 < x < 6$ (1,0 điểm); tìm được $x = 2$ cm, $V = 128$ cm³ (1,0 điểm).
'''
md = md.replace('------ HẾT ------', r'\-\-\-\-\-- HẾT \-\-\-\-\--')
(tmp / 'de.md').write_text(md)
subprocess.run(['pandoc', 'de.md', '-o', 'de.docx', '-f', 'markdown-auto_identifiers-implicit_figures'], cwd=tmp, check=True)
d = Document(tmp / 'de.docx')
for s in d.styles:
    if s.type == 1:
        s.font.name = 'Times New Roman'; s.font.size = Pt(12)
        rf = s.element.get_or_add_rPr().get_or_add_rFonts()
        for k in list(rf.attrib):
            if 'heme' in k: del rf.attrib[k]
        for k in ('w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia'): rf.set(qn(k), 'Times New Roman')
for p in d.paragraphs[:3]: p.alignment = WD_ALIGN_PARAGRAPH.CENTER
for t in d.tables: t.style = None; 
from docx.oxml import OxmlElement
for t in d.tables:
    b = OxmlElement('w:tblBorders')
    for k in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        e = OxmlElement('w:' + k); e.set(qn('w:val'), 'single'); e.set(qn('w:sz'), '4'); e.set(qn('w:color'), '000000'); b.append(e)
    t._tbl.tblPr.append(b)
from docx.shared import Cm
for sec in d.sections: sec.page_width, sec.page_height = Cm(21), Cm(29.7); sec.left_margin = sec.right_margin = sec.top_margin = sec.bottom_margin = Cm(2)
d.save(out / 'de-mau-toan.docx')
css = '<style>@page{size:A4;margin:18mm}body{font:12pt/1.45 "Liberation Serif",serif;max-width:none;margin:0;padding:0}p{margin:.35em 0}table{border-collapse:collapse;margin:.5em 0}td,th{border:1px solid #000;padding:2px 10px;font-weight:400}</style>'
(tmp / 'css.html').write_text(css)
subprocess.run(['pandoc', 'de.md', '-s', '-o', 'de.html', '--mathml', '--embed-resources', '-H', 'css.html', '--metadata', 'title= ', '-f', 'markdown-auto_identifiers-implicit_figures'], cwd=tmp, check=True)
subprocess.run(['node', '-e', '''const{chromium}=require("playwright");(async()=>{const b=await chromium.launch();const p=await b.newPage();await p.goto("file://"+process.argv[1]);await p.evaluate(()=>document.querySelector("header")?.remove());await p.pdf({path:process.argv[2],preferCSSPageSize:true,displayHeaderFooter:true,headerTemplate:"<i></i>",footerTemplate:'<div style="font-size:9px;width:100%;text-align:center">Trang <span class=pageNumber></span>/<span class=totalPages></span></div>'});await b.close()})()''', str(tmp / 'de.html'), str(out / 'de-mau-toan.pdf')], check=True)
subprocess.run(['pdftoppm', '-r', '110', '-png', str(out / 'de-mau-toan.pdf'), str(tmp / 'trang')], check=True)
