import { type Progress } from './pdf.ts';
import { textOf } from './rich.ts';
import { segment } from './segment.ts';
import { saveExam, saveFiles, uid } from './store.ts';
import type { Exam } from './types.ts';

export async function importFile(file: File, progress: Progress): Promise<Exam> {
  const ext = file.name.split('.').pop()?.toLowerCase();
  const id = uid(), createdAt = Date.now();
  if (ext === 'pdf') {
    const { parsePdf } = await import('./pdf.ts');
    const { exam, files } = await parsePdf(file, file.name, progress);
    const full: Exam = { ...exam, id, createdAt };
    await saveFiles(id, files);
    await saveExam(full);
    return full;
  }
  if (ext === 'docx') {
    progress('Đang đọc file Word', 0.2);
    const [{ parseDocx }, { convertMetafiles }] = await Promise.all([import('./docx.ts'), import('./metafile.ts')]);
    const { blob, converted } = await convertMetafiles(file).catch(() => { throw new Error('Không mở được file Word. File có thể bị hỏng hoặc đặt mật khẩu.'); });
    const blocks = await parseDocx(blob, converted);
    progress('Đang tách câu', 0.8);
    const s = segment(blocks, { wrap: false, fileName: file.name });
    const full: Exam = {
      id, createdAt, title: s.title, header: s.header, footer: s.footer, minutes: s.minutes, minutesFromFile: s.minutes !== null,
      script: s.script, sections: s.sections, warnings: s.warnings, leak: s.leak, tailText: s.tail !== null ? textOf(blocks[s.tail].runs) : undefined, kind: 'docx', scanned: false, fileName: file.name, ready: false,
    };
    await saveFiles(id, { file: blob, pages: [] });
    await saveExam(full);
    return full;
  }
  if (ext === 'doc') throw new Error('File .doc là định dạng Word cũ. Hãy mở bằng Word, chọn Lưu thành → .docx rồi tải lại.');
  throw new Error('Web chỉ nhận file .pdf hoặc .docx.');
}
