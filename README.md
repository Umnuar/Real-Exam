# Real Exam

Tải đề PDF hoặc Word lên, soát lại, rồi làm bài ngay trên web. Web không tự đặt câu hỏi: nội dung, thứ tự, số câu và điểm lấy từ file đề.

**[Dùng thử](https://umnuar.github.io/Real-Exam/)**

## Chạy

Cần Node 22 trở lên.

```bash
npm install
npm run dev
```

Bản chính thức:

```bash
npm run build
npm start
```

Máy chủ mặc định chỉ nghe ở `127.0.0.1:4173`. Đổi bằng biến `HOST` và `PORT`.

## Bật AI (không bắt buộc)

AI giải các câu thiếu đáp án và gợi ý điểm tự luận. Không bật thì mọi phần khác vẫn chạy.

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

| Biến | Ý nghĩa |
|---|---|
| `ANTHROPIC_API_KEY` | Có khoá này thì AI tự bật |
| `REAL_EXAM_AI=1` | Bật AI khi dùng `ant auth login` thay cho khoá |
| `REAL_EXAM_MODEL` | Đổi mô hình |

Máy chủ chưa có đăng nhập. Ai mở được web đều gọi được AI bằng khoá của bạn, nên đừng đặt `HOST=0.0.0.0` trên mạng công cộng khi AI đang bật.

### AI trên GitHub Pages

Không có máy chủ nên người chấm tự nhập khoá ở trang `#/ai` (NightRouter hoặc Anthropic). Khoá chỉ nằm trong `localStorage` của trình duyệt đó; không bao giờ ghi khoá vào mã nguồn. AI chấm từng ý, web cộng điểm, người chấm chốt.

### Tự chấm tự luận khi nộp bài

Cần một máy chủ nhỏ giữ khoá API, vì mọi thứ trong GitHub Pages đều công khai. Xem [worker/README.md](worker/README.md). Điểm AI được tính tạm và ghi rõ, người chấm chốt hoặc sửa lại.

## Đăng đề công khai

Soát xong, bấm “Đăng công khai” và nhập mã đăng đề. Đề hiện ở trang đầu cho mọi người, kèm link riêng `#/de/ID`; file nghe đi cùng đề. Người làm không cần mã, điểm lưu trên trình duyệt của họ. Đăng lại thì bản mới thay bản cũ, bài đã làm vẫn còn. Cách bật: [worker/README.md](worker/README.md).

## Gửi bài cho người chấm

Trang kết quả xuất file `.realexam` gồm đề và bài làm; người chấm thả vào trang đầu. File nằm trên máy người làm nên có thể bị sửa, không dùng thay cho thi có giám sát.

## Mẫu soạn đề

`public/samples/mau-soan-de.docx` là file Word trống, tải được ở trang đầu. Số câu và phương án là đánh số tự động, hướng dẫn nằm trong chú thích bên lề. Chỗ nào chưa điền thì web gắn cờ khi soát đề. Tạo lại bằng `scripts/make-template.py`.

## Cách đọc đề

- **Word**: đọc thẳng chữ, hình, bảng, công thức Word, số câu tự động. Công thức MathType được vẽ lại và luôn bị gắn cờ để soát.
- **PDF**: đọc chữ để tìm từng câu. Câu có công thức, hình hoặc bảng thì hiển thị ảnh cắt nguyên từ đề gốc.
- **PDF scan hoặc phông VNI, TCVN3**: nhận dạng chữ ngay trong trình duyệt để tìm vị trí câu. Câu hiển thị bằng ảnh cắt và mọi câu đều cần soát.
- **Đáp án**: đọc bảng đáp án cuối file, “Chọn B” trong lời giải, hoặc chữ cái được tô màu, gạch chân. Phần đáp án bị ẩn khỏi “Đề gốc” khi đang làm bài.

Đề và bài làm lưu trong IndexedDB của trình duyệt, chưa đồng bộ giữa các máy.

## Đề tiếng Anh

- Mỗi mục I, II, III (hoặc lời chỉ dẫn sang dạng bài khác) thành một phần. Điểm ghi ở PART được chia cho các câu trong PART.
- Đoạn văn dài được ghim cạnh câu hỏi. Chỗ trống (1), (2) hiện luôn phương án đã chọn.
- Đáp án chữ bỏ qua hoa thường, dấu câu và dạng rút gọn (`I'm` = `I am`). Trong bảng đáp án, `a / b` là hai cách đúng, `(that)` là có hoặc không đều đúng.
- Viết lại câu mà khác đáp án thì chờ người hoặc AI chấm, không tự tính sai.
- Phần nghe: gắn file MP3, để trình duyệt đọc lời bài nghe (mục TAPESCRIPT trong file hoặc dán vào), tự phát bên ngoài, hoặc bỏ phần nghe. File nghe chỉ lưu trên trình duyệt đã gắn.

Có lời bài nghe thì tạo được file MP3 bằng ElevenLabs ngay khi soát đề: giọng ngẫu nhiên, mỗi người nói một giọng. Người nghe đổi được tốc độ 0,5x đến 2x.

File có nhiều đề (nhiều mã đề, tuyển tập) được tách thành từng đề riêng. Đáp án gom cuối file được chia theo tên đề hoặc cột mã đề; không rõ của đề nào thì web không dùng và báo lại.

Đề mẫu tạo bằng `scripts/make-english.py`, mẫu trống để soạn đề tạo bằng `scripts/make-template-english.py`.

## Mã nguồn

| Tệp | Việc |
|---|---|
| `src/lib/segment.ts` | Tách phần, câu, phương án, điểm |
| `src/lib/answerKey.ts` | Đọc đáp án trong file |
| `src/lib/docx.ts`, `omml.ts`, `metafile.ts` | Đọc Word, công thức, WMF/EMF |
| `src/lib/pdf.ts`, `pdfLines.ts` | Đọc PDF, OCR, cắt vùng câu |
| `src/lib/grade.ts` | Chấm điểm |
| `src/ui/` | Trang đầu, soát đề, làm bài, kết quả |
| `server/` | Phục vụ web và gọi AI |

`npm test` chạy kiểm thử. `scripts/make-samples.py` tạo lại đề mẫu.

## Đưa lên GitHub Pages

`.github/workflows/pages.yml` tự build và đăng web mỗi khi `main` có thay đổi. Cần bật một lần ở **Settings > Pages > Source: GitHub Actions**. Địa chỉ: https://umnuar.github.io/Real-Exam/

GitHub Pages chỉ phục vụ tệp tĩnh nên không có AI giải đề và gợi ý điểm; các phần còn lại chạy đủ. Đề và bài làm vẫn chỉ nằm trong trình duyệt của người dùng.

## Giấy phép

[MIT](LICENSE).
