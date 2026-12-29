export type QType = 'mcq' | 'tf' | 'short' | 'essay';

/** Vùng cắt trên một trang của đề gốc, toạ độ tính theo tỉ lệ 0..1 của trang. */
export interface Crop { page: number; x0: number; x1: number; y0: number; y1: number }

export interface Option { key: string; html: string }

/** mcq: "A" · tf: "DSDS" (Đ/S cho từng ý, "?" là chưa có) · short: "12,5" (nhiều đáp số cách nhau bởi ;) · essay: đáp án/thang điểm dạng chữ */
export type AnswerSource = 'file' | 'user' | 'ai';

export interface Question {
  id: string;
  num: number;
  label: string;
  type: QType;
  /** Ngữ liệu dùng chung đứng ngay trước câu này trong đề. */
  context?: string;
  contextCrops?: Crop[];
  stem: string;
  options: Option[];
  /** Phần đứng sau các phương án (hình, ghi chú). */
  after?: string;
  crops?: Crop[];
  /** 'image': hiển thị đúng vùng cắt từ đề gốc thay cho chữ máy đọc. */
  display: 'text' | 'image';
  points: number;
  pointsFromFile: boolean;
  answer: string;
  answerSource?: AnswerSource;
  solution?: string;
  /** Lý do máy đọc không chắc. Còn phần tử nào và chưa "reviewed" thì tô vàng. */
  flags: string[];
  reviewed: boolean;
  /** Câu của đề tiếng Anh: chấm chữ theo quy tắc tiếng Anh. */
  en?: boolean;
  /** Viết lại câu…: khác đáp án vẫn có thể đúng nên không tự chấm sai. */
  open?: boolean;
  /** Đoạn văn có gạch chân hay hình nên phải xem bằng ảnh. */
  contextImage?: boolean;
}

export interface Section {
  id: string;
  title: string;
  intro: string;
  introCrops?: Crop[];
  introImage?: boolean;
  listening?: boolean;
  type: QType | null;
  questions: Question[];
  /** Tỉ lệ điểm khi đúng 1, 2, 3, 4 ý của câu đúng/sai. */
  tfScale: number[];
  /** Người soát đã chấp nhận mức điểm mà đề không ghi. */
  pointsOk?: boolean;
}

/** 'tail': đáp án ở cuối file, cắt được. 'inline': đáp án/lời giải nằm lẫn trong câu. */
export type Leak = 'none' | 'tail' | 'inline';

/** audio: file MP3 · script: máy đọc lời bài nghe · out: người coi thi tự phát · skip: bỏ phần nghe */
export interface Listen { mode: 'audio' | 'script' | 'out' | 'skip'; plays: number | null; names?: string[]; /** Tên các giọng AI đã đọc, khi file do web tạo. */ voices?: string[] }

export interface Exam {
  id: string;
  title: string;
  header: string;
  headerCrops?: Crop[];
  footer: string;
  minutes: number | null;
  minutesFromFile: boolean;
  sections: Section[];
  warnings: string[];
  leak: Leak;
  /** Điểm bắt đầu phần đáp án trong bản PDF. */
  tailAt?: { page: number; y: number };
  /** Dòng mở đầu phần đáp án, để cắt bản Word gốc. */
  tailText?: string;
  /** Lời bài nghe in kèm trong file hoặc người soát dán vào. */
  script?: string;
  listen?: Listen;
  kind: 'pdf' | 'docx';
  scanned: boolean;
  fileName: string;
  createdAt: number;
  ready: boolean;
  /** Bản tải từ kho công khai; số là lần đăng, khác với kho thì tải lại. */
  online?: number;
  /** Đề của máy này đã đăng lên kho lúc nào. */
  published?: number;
}

/** Tệp nặng để riêng, không nạp khi chỉ liệt kê đề. */
export interface ExamFiles { file: Blob; pages: { blob: Blob; w: number; h: number }[] }

/** auto: máy chủ chấm ngay khi nộp, tính tạm vào tổng tới khi người chấm chốt. */
export interface AiGrade { score: number; feedback: string; auto?: boolean }

export interface Attempt {
  id: string;
  examId: string;
  questionIds: string[];
  retry: boolean;
  /** Tên người làm, chỉ có ở bài mở từ file gửi chấm. */
  by?: string;
  answers: Record<string, string>;
  photos: Record<string, string[]>;
  marked: Record<string, boolean>;
  startedAt: number;
  deadline: number | null;
  submittedAt: number | null;
  /** Số lượt đã nghe. */
  plays?: number;
  /** Điểm người chấm chốt cho câu tự luận. */
  manual: Record<string, number>;
  ai: Record<string, AiGrade>;
}
