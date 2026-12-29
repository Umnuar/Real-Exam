import JSZip from 'jszip';
import type { Block } from '../src/lib/rich.ts';
import { segment } from '../src/lib/segment.ts';

export const blocks = (text: string): Block[] => text.trim().split('\n').map(t => ({ runs: [{ t: t.trim().replace(/\\t/g, '\t') }], brk: true }));
export const read = (text: string, wrap = false) => segment(blocks(text), { wrap, fileName: 'de.docx' });

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
export async function docx(body: string, numbering = ''): Promise<Blob> {
  const z = new JSZip();
  z.file('word/document.xml', `<w:document ${W}><w:body>${body}</w:body></w:document>`);
  if (numbering) z.file('word/numbering.xml', `<w:numbering ${W}>${numbering}</w:numbering>`);
  const b = await z.generateAsync({ type: 'arraybuffer' });
  return { arrayBuffer: async () => b } as Blob;
}
export const p = (inner: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`;
export const r = (t: string, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
