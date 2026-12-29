import { type Progress } from './pdf.ts';
import { textOf } from './rich.ts';
import { segment } from './segment.ts';
import { saveExam, saveFiles, uid } from './store.ts';
import { nameParts, splitExams } from './split.ts';
import type { Exam, ExamFiles } from './types.ts';

export async function importFile(file: File, progress: Progress): Promise<Exam[]> {
  const ext = file.name.split('.').pop()?.toLowerCase();
  const now = Date.now();
  // Đề đầu trong file đứng đầu danh sách.
  const keep = async (list: { exam: Omit<Exam, 'id' | 'createdAt'>; files: ExamFiles }[]) => {
    const out: Exam[] = list.map((x, i) => ({ ...x.exam, id: uid(), createdAt: now - i }));
    for (const [i, e] of out.entries()) { await saveFiles(e.id, list[i].files); await saveExam(e); }
    return out;
  };
  if (ext === 'pdf') {
    const { parsePdf } = await import('./pdf.ts');
    return keep(await parsePdf(file, file.name, progress));
  }
  if (ext === 'docx') {
    progress('Đang đọc file Word', 0.2);
    const [{ cutDocx, parseDocx }, { convertMetafiles }] = await Promise.all([import('./docx.ts'), import('./metafile.ts')]);
    const { blob, converted } = await convertMetafiles(file).catch(() => { throw new Error('Không mở được file Word. File có thể bị hỏng hoặc đặt mật khẩu.'); });
    const blocks = await parseDocx(blob, converted);
    progress('Đang tách câu', 0.8);
    const parts = splitExams(blocks), many = parts.length > 1;
    const list = await Promise.all(parts.map(async part => {
      const own = blocks.slice(part.from, part.to);
      const s = segment(own, { wrap: false, fileName: file.name, key: part.key });
      const exam: Omit<Exam, 'id' | 'createdAt'> = {
        title: s.title, header: s.header, footer: s.footer, minutes: s.minutes, minutesFromFile: s.minutes !== null,
        script: s.script, sections: s.sections, warnings: part.warning ? [...s.warnings, part.warning] : s.warnings, leak: s.leak, tailText: s.tail !== null ? textOf(own[s.tail].runs) : undefined, kind: 'docx', scanned: false, fileName: file.name, ready: false,
      };
      return { exam, files: { file: many ? await cutDocx(blob, own[0].at!, blocks[part.to]?.at ?? Infinity) : blob, pages: [] } };
    }));
    if (many) nameParts(list.map(x => x.exam.title), parts).forEach((t, i) => { list[i].exam.title = t; });
    return keep(list);
  }
  if (ext === 'doc') throw new Error('File .doc là định dạng Word cũ. Hãy mở bằng Word, chọn Lưu thành → .docx rồi tải lại.');
  throw new Error('Web chỉ nhận file .pdf hoặc .docx.');
}
