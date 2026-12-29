/** Nối các đoạn MP3 cùng định dạng thành một file, chèn khoảng lặng giữa các đoạn. */
const RATE = [[11025, 12000, 8000], [], [22050, 24000, 16000], [44100, 48000, 32000]];
const V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

interface Frame { size: number; seconds: number }
function frameAt(b: Uint8Array, i: number): Frame | null {
  if (b[i] !== 0xff || (b[i + 1] & 0xe6) !== 0xe2) return null; // chỉ Layer III
  const v = (b[i + 1] >> 3) & 3, rate = RATE[v]?.[(b[i + 2] >> 2) & 3], kbps = (v === 3 ? V1 : V2)[b[i + 2] >> 4];
  if (!rate || !kbps) return null;
  const n = v === 3 ? 1152 : 576;
  return { size: Math.floor(n / 8 * kbps * 1000 / rate) + ((b[i + 2] >> 1) & 1), seconds: n / rate };
}

/** Bỏ nhãn ID3 và khung Xing/Info, vì khung đó ghi độ dài của riêng một đoạn. */
function body(b: Uint8Array): Uint8Array {
  let i = b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33 ? 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) : 0;
  while (i < b.length - 4 && !frameAt(b, i)) i++;
  const f = frameAt(b, i);
  if (!f) throw new Error('File âm thanh nhận về bị hỏng. Hãy thử lại.');
  if (/Xing|Info|VBRI/.test(String.fromCharCode(...b.subarray(i, i + Math.min(f.size, 60))))) i += f.size;
  const tail = b.length > 128 && String.fromCharCode(...b.subarray(b.length - 128, b.length - 125)) === 'TAG' ? 128 : 0;
  return b.subarray(i, b.length - tail);
}

/** gap: số giây lặng đứng trước đoạn. */
export function joinMp3(parts: { data: Uint8Array; gap: number }[]): Blob {
  const out: BlobPart[] = [];
  parts.forEach(({ data, gap }, k) => {
    const b = body(data), f = frameAt(b, 0)!;
    if (k && gap) {
      // Khung có phần dữ liệu toàn số 0 là một khung lặng hợp lệ.
      const quiet = new Uint8Array(f.size);
      quiet.set(b.subarray(0, 4));
      quiet[1] |= 1; // không kèm mã kiểm tra
      for (let n = Math.round(gap / f.seconds); n > 0; n--) out.push(quiet);
    }
    out.push(b as BlobPart);
  });
  return new Blob(out, { type: 'audio/mpeg' });
}
