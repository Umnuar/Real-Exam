/** Trình duyệt không vẽ được WMF/EMF, định dạng ảnh xem trước của công thức MathType.
 *  Vẽ chúng ra PNG ngay trong file để cả bản đề gốc lẫn bản làm bài đều hiện được. */
import JSZip from 'jszip';

export async function convertMetafiles(file: Blob): Promise<{ blob: Blob; converted: Set<string> }> {
  const converted = new Set<string>();
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const metas = Object.keys(zip.files).filter(p => /^word\/media\/.*\.(wmf|emf)$/i.test(p));
  if (!metas.length) return { blob: file, converted };
  const { WMFJS, EMFJS } = await import('rtf.js');
  WMFJS.loggingEnabled(false);
  EMFJS.loggingEnabled(false);
  for (const p of metas) {
    try {
      const png = await draw(await zip.file(p)!.async('arraybuffer'), /emf$/i.test(p) ? EMFJS : WMFJS, /emf$/i.test(p));
      if (png) { zip.file(p, png); converted.add(p); }
    } catch { /* để nguyên, bộ đọc Word sẽ gắn cờ */ }
  }
  return { blob: await zip.generateAsync({ type: 'blob' }), converted };
}

async function draw(buf: ArrayBuffer, lib: any, emf: boolean): Promise<Blob | null> {
  const v = new DataView(buf);
  let w: number, h: number;
  if (emf) { w = (v.getInt32(32, true) - v.getInt32(24, true)) / 26.46; h = (v.getInt32(36, true) - v.getInt32(28, true)) / 26.46; }
  else if (v.getUint32(0, true) === 0x9ac6cdd7) {
    const inch = v.getUint16(14, true) || 1440;
    w = (v.getInt16(10, true) - v.getInt16(6, true)) * 96 / inch;
    h = (v.getInt16(12, true) - v.getInt16(8, true)) * 96 / inch;
  } else return null;
  if (!(w > 0 && h > 0) || w > 4000 || h > 4000) return null;
  const k = 3;
  const svg: SVGElement = new lib.Renderer(buf).render({ width: `${w * k}px`, height: `${h * k}px`, xExt: w * k, yExt: h * k, mapMode: 8 });
  // Thư viện đôi khi chọn sai phông và vẽ chữ bé tí, coi như mất chữ: thà báo hỏng còn hơn hiện công thức thiếu mẫu số.
  if ([...svg.querySelectorAll('text')].some(t => t.textContent?.trim() && Number(t.getAttribute('font-size')) < 4 * k)) return null;
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await img.decode();
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0);
  // Ảnh trắng trơn nghĩa là không vẽ được, đừng thay công thức bằng chỗ trống.
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let ink = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] < 160) ink++;
  return ink < 8 ? null : new Promise(ok => c.toBlob(ok, 'image/png'));
}
