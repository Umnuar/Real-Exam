// Chép engine OCR, dữ liệu tiếng Việt và phông PDF vào public/vendor để web chạy không cần CDN.
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const dir = p => dirname(require.resolve(p + '/package.json'));
const out = new URL('../public/vendor/', import.meta.url).pathname;
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'ocr/core'), { recursive: true });
mkdirSync(join(out, 'ocr/lang'), { recursive: true });

cpSync(join(dir('tesseract.js'), 'dist/worker.min.js'), join(out, 'ocr/worker.min.js'));
const core = dir('tesseract.js-core');
for (const f of readdirSync(core)) if (/lstm\.(wasm\.)?js$|lstm\.wasm$/.test(f)) cpSync(join(core, f), join(out, 'ocr/core', f));
cpSync(join(dir('@tesseract.js-data/vie'), '4.0.0_best_int/vie.traineddata.gz'), join(out, 'ocr/lang/vie.traineddata.gz'));
const pdf = dir('pdfjs-dist');
for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) cpSync(join(pdf, d), join(out, 'pdf', d), { recursive: true });
