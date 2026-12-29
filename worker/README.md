# Máy chủ chấm tự luận

Cloudflare Worker giữ khoá API, để web trên GitHub Pages chấm tự luận bằng AI ngay khi nộp bài mà không lộ khoá.

1. Cloudflare > **Workers & Pages** > **Create application** > **GitHub**, cho phép kết nối rồi chọn repo `Real-Exam`.
2. Đặt tên `real-exam` (phải trùng `name` trong `wrangler.toml`), các ô khác để nguyên. Bấm **Save and Deploy**. Sau này `main` thay đổi thì Cloudflare tự cài lại.
3. Mở Worker vừa tạo > **Settings** > **Variables and Secrets** > **Add**, chọn loại **Secret**, thêm `API_KEY` (khoá API) và `CLASS_CODE` (mã lớp, ít nhất 6 ký tự), rồi bấm **Deploy**.
4. Mở địa chỉ dạng `https://real-exam.<tên>.workers.dev`. Thấy `"sanSang":true` là xong.
5. Ghi địa chỉ đó vào `GRADER_URL` trong `src/config.ts`. Khi máy chủ chưa đủ khoá, web tự ẩn phần chấm này.

Đổi khoá hay mã lớp: làm lại bước 3. Nút “Deploy to Cloudflare” báo “Invalid repository URL” với thư mục con này nên không dùng.

## Kho đề công khai

Thêm Secret `PUBLISH_CODE` (mã đăng đề, ít nhất 6 ký tự, **khác** `CLASS_CODE`) như bước 3. Địa chỉ máy chủ hiện `"dangDe":true` là dùng được. Ai có mã này đều đăng và gỡ được đề, nên đừng đưa cho học sinh.

- Ai cũng xem danh sách, tải đề và làm bài được, không cần mã. Bài làm và điểm không gửi lên máy chủ.
- Gói tải về có cả đáp án vì web chấm ngay trên máy người làm. Không dùng cho thi thật.
- Mỗi đề tối đa 80 MB, cả kho tối đa 4 GB. Nhập sai mã 20 lần trong ngày từ một địa chỉ mạng thì bị chặn tới hôm sau.

## Giọng đọc tiếng Anh (ElevenLabs)

Thêm Secret `ELEVENLABS_API_KEY` như bước 3. Khoá cần quyền **Text to Speech** và **Voices (Read)**. Địa chỉ máy chủ hiện `"docGiong":true` là dùng được.

- Chỉ người có `PUBLISH_CODE` tạo được giọng, lúc soát đề. File MP3 tạo xong nằm trong đề nên học sinh nghe không tốn credit.
- Tối đa `TTS_LIMIT` ký tự mỗi ngày, mặc định 20000. Đổi mô hình bằng `TTS_MODEL`, mặc định `eleven_v4`.
- ElevenLabs có thể chặn tài khoản miễn phí khi gọi từ máy chủ; khi đó web báo rõ.

## Chống lạm dụng

- Phải có mã lớp. Nhập sai 100 lần trong ngày từ một địa chỉ mạng thì bị chặn tới hôm sau.
- Mỗi ngày chấm tối đa `DAILY_LIMIT` câu (giờ Việt Nam).
- Chỉ trả về điểm và nhận xét. Người có mã lớp vẫn tự soạn được "đề" để gửi, nên giới hạn mỗi ngày là chốt chặn chi phí.
