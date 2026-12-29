/** Công thức kiểu cũ của Word, gõ bằng trường { EQ \f(1,2) } → MathML. */
import { mo, token } from './omml.ts';

/** Đánh dấu chữ được định dạng mũ, chỉ số bên trong trường. */
export const SUP = '\uE001', SUB = '\uE003', END = '\uE002';

const row = (s: string) => `<mrow>${s}</mrow>`;
const ACCENT = /^(?:<mrow>)*<mo>([→\u20D7^ˆ¯‾~])<\/mo>(?:<\/mrow>)*$/;

export function eqToMathml(instr: string): string {
  const s = instr.replace(/^\s*EQ\s*/i, '');
  let i = 0;
  const text = (t: string) => t.split(/([\uE001\uE003][^\uE002]*\uE002)/).map(x => {
    if (x[0] !== SUP && x[0] !== SUB) return token(x, false);
    const tag = x[0] === SUP ? 'msup' : 'msub';
    return `<${tag}><mrow></mrow>${row(token(x.slice(1, -1), false))}</${tag}>`;
  }).join('');

  /** Các phần trong ngoặc, ngăn bằng dấu phẩy hoặc chấm phẩy. */
  const args = (): string[] => {
    while (s[i] === ' ') i++;
    if (s[i] !== '(') return [];
    i++;
    // Máy tiếng Việt dùng dấu chấm phẩy để ngăn, khi đó dấu phẩy là số thập phân.
    let depth = 1, semi = false;
    for (let k = i; k < s.length && depth; k++) {
      if (s[k] === '\\') k++;
      else if (s[k] === '(') depth++;
      else if (s[k] === ')') depth--;
      else if (s[k] === ';' && depth === 1) semi = true;
    }
    const out = [''];
    while (i < s.length && s[i] !== ')') {
      if (s[i] === (semi ? ';' : ',')) { i++; out.push(''); } else out[out.length - 1] += seq(semi ? ';' : ',');
    }
    i++;
    return out;
  };
  const seq = (sep: string): string => {
    let out = '', plain = '';
    const flush = () => { out += text(plain); plain = ''; };
    while (i < s.length) {
      const c = s[i];
      if (c === ')' || c === sep) break;
      if (c === '\\') {
        if (/[a-z]/i.test(s[i + 1] ?? '')) { flush(); out += command(); } else { plain += s[i + 1] ?? ''; i += 2; }
      } else if (c === '(') { flush(); i++; out += mo('(') + seq('') + mo(')'); i++; } else { plain += c; i++; }
    }
    flush();
    return out;
  };
  const command = (): string => {
    const name = s[i + 1].toLowerCase();
    i += 2;
    const opts: Record<string, string> = {};
    for (;;) {
      const m = /^\s*\\([a-z]{2})\s*(\d*)/i.exec(s.slice(i));
      if (!m) break;
      const o = m[1].toLowerCase();
      i += m[0].length;
      if (/^[lrbf]c$/.test(o)) { opts[o] = s[i + 1] ?? ''; i += 2; } else opts[o] = m[2];
    }
    const a = args();
    const [x = '', y = '', z = ''] = a;
    switch (name) {
      case 'f': return `<mfrac>${row(x)}${row(y)}</mfrac>`;
      case 'r': return a.length > 1 && x.trim() ? `<mroot>${row(y)}${row(x)}</mroot>` : `<msqrt>${a.length > 1 ? y : x}</msqrt>`;
      case 's': return 'do' in opts ? `<msub><mrow></mrow>${row(x)}</msub>` : 'up' in opts ? `<msup><mrow></mrow>${row(x)}</msup>` : a.join('');
      case 'b': {
        const pair: Record<string, string> = { '(': ')', '[': ']', '{': '}', '<': '>', '|': '|' };
        const none = !('lc' in opts) && !('rc' in opts) && !('bc' in opts);
        const l = none ? '(' : opts.lc ?? opts.bc ?? '', r = none ? ')' : opts.rc ?? (opts.bc && (pair[opts.bc] ?? opts.bc)) ?? '';
        return row((l.trim() && mo(l)) + a.join(mo(',')) + (r.trim() && mo(r)));
      }
      case 'a': {
        const n = Number(opts.co) || 1;
        let t = '';
        for (let k = 0; k < a.length; k += n) t += `<mtr>${a.slice(k, k + n).map(c => `<mtd style="text-align:${'ac' in opts ? 'center' : 'ar' in opts ? 'right' : 'left'}">${c}</mtd>`).join('')}</mtr>`;
        return `<mtable>${t}</mtable>`;
      }
      case 'i': {
        const op = 'su' in opts ? '∑' : 'pr' in opts ? '∏' : opts.fc ?? '∫';
        const tag = op === '∫' || 'in' in opts ? 'msubsup' : 'munderover';
        return `<${tag}><mo largeop="true">${op}</mo>${row(x)}${row(y)}</${tag}>` + z;
      }
      case 'x': return 'to' in opts ? `<mover>${row(a.join(''))}${mo('‾')}</mover>` : 'bo' in opts ? `<munder>${row(a.join(''))}${mo('_')}</munder>` : row(a.join(''));
      case 'o': {
        // Chồng chữ: mũi tên vectơ, mũ góc, hoặc số trên và số dưới.
        const part = a.map(p => /^<(msup|msub)><mrow><\/mrow>([\s\S]*)<\/\1>$/.exec(p));
        const acc = part.findIndex(p => p?.[1] === 'msup' && ACCENT.test(p[2]));
        if (acc >= 0) return `<mover accent="true">${row(a.filter((_, k) => k !== acc).join(''))}${mo(ACCENT.exec(part[acc]![2])![1].replace(/[\^ˆ]/, '\u0302').replace('\u20D7', '→'))}</mover>`;
        const up = part.find(p => p?.[1] === 'msup'), down = part.find(p => p?.[1] === 'msub');
        if (up && down) return `<msubsup><mrow></mrow>${down[2]}${up[2]}</msubsup>`;
        return a.join('');
      }
      default: return a.join('');
    }
  };
  let out = '';
  while (i < s.length) { out += seq(''); if (s[i] === ')') { out += mo(')'); i++; } }
  return `<math xmlns="http://www.w3.org/1998/Math/MathML">${row(out)}</math>`;
}
