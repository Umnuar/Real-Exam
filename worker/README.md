# Máy chủ chấm tự luận

Cloudflare Worker giữ khoá API, để web trên GitHub Pages chấm tự luận bằng AI ngay khi nộp bài mà không lộ khoá.

1. Cloudflare > **Workers & Pages** > **Create application** > **GitHub**, cho phép kết nối rồi chọn repo `Real-Exam`.
2. Đặt tên `real-exam-cham` (phải trùng `name` trong `wrangler.toml`), **Root directory** là `worker`, **Build command** để trống, **Deploy command** là `npx wrangler deploy`. Bấm **Save and Deploy**.
3. Mở Worker vừa tạo > **Settings** > **Variables and Secrets** > **Add**, chọn loại **Secret**, thêm `API_KEY` (khoá API) và `CLASS_CODE` (mã lớp, ít nhất 6 ký tự), rồi bấm **Deploy**.
4. Mở địa chỉ dạng `https://real-exam-cham.<tên>.workers.dev`. Thấy `"sanSang":true` là xong.
5. Ghi địa chỉ đó vào `GRADER_URL` trong `src/config.ts`.

Đổi khoá hay mã lớp: làm lại bước 3. Nút “Deploy to Cloudflare” báo “Invalid repository URL” với thư mục con này nên không dùng.

## Chống lạm dụng

- Phải có mã lớp. Nhập sai 100 lần trong ngày từ một địa chỉ mạng thì bị chặn tới hôm sau.
- Mỗi ngày chấm tối đa `DAILY_LIMIT` câu (giờ Việt Nam).
- Chỉ trả về điểm và nhận xét. Người có mã lớp vẫn tự soạn được "đề" để gửi, nên giới hạn mỗi ngày là chốt chặn chi phí.
