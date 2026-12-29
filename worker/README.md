# Máy chủ chấm tự luận

Cloudflare Worker giữ khoá API, để web trên GitHub Pages chấm tự luận bằng AI ngay khi nộp bài mà không lộ khoá.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Umnuar/Real-Exam/tree/main/worker)

1. Bấm nút trên, đăng nhập Cloudflare (gói miễn phí) và cho phép kết nối GitHub. Cloudflare chép thư mục này thành một repo mới của bạn.
2. Điền `API_KEY` (khoá API) và `CLASS_CODE` (mã lớp, ít nhất 6 ký tự). Các ô khác để nguyên.
3. Bấm triển khai, rồi mở địa chỉ dạng `https://real-exam-cham.<tên>.workers.dev`. Thấy `"sanSang":true` là xong.
4. Ghi địa chỉ đó vào `GRADER_URL` trong `src/config.ts` của repo chính.

Đổi khoá hay mã lớp: Cloudflare > Workers > real-exam-cham > Settings > Variables and Secrets.

## Chống lạm dụng

- Phải có mã lớp. Nhập sai 100 lần trong ngày từ một địa chỉ mạng thì bị chặn tới hôm sau.
- Mỗi ngày chấm tối đa `DAILY_LIMIT` câu (giờ Việt Nam).
- Chỉ trả về điểm và nhận xét. Người có mã lớp vẫn tự soạn được "đề" để gửi, nên giới hạn mỗi ngày là chốt chặn chi phí.
