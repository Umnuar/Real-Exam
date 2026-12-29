/** Địa chỉ máy chủ chấm tự luận (thư mục worker/). Để trống thì web không tự chấm. Đây không phải bí mật; khoá API nằm trên máy chủ. */
export const GRADER_URL: string = import.meta.env.VITE_GRADER_URL ?? 'https://real-exam.baotruongminh201.workers.dev';
