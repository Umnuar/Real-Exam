/** Công thức Word (OMML) → MathML, trình duyệt vẽ trực tiếp. */
import { esc } from './rich.ts';

const kids = (e: Element | null | undefined) => (e ? [...e.children] : []);
const kid = (e: Element | null | undefined, n: string) => kids(e).find(c => c.localName === n);
const val = (e: Element | undefined) => (e ? [...e.attributes].find(a => a.localName === 'val')?.value : undefined);
const row = (s: string) => `<mrow>${s}</mrow>`;
export const mo = (c: string, stretchy = true) => `<mo stretchy="${stretchy}">${esc(c)}</mo>`;

/** Chữ hai nét, chữ viết, chữ đậm: Unicode có sẵn kí tự riêng cho từng kiểu. */
const HOLES: Record<string, string> = { 'dC': 'ℂ', 'dH': 'ℍ', 'dN': 'ℕ', 'dP': 'ℙ', 'dQ': 'ℚ', 'dR': 'ℝ', 'dZ': 'ℤ', 'sB': 'ℬ', 'sE': 'ℰ', 'sF': 'ℱ', 'sH': 'ℋ', 'sI': 'ℐ', 'sL': 'ℒ', 'sM': 'ℳ', 'sR': 'ℛ', 'se': 'ℯ', 'sg': 'ℊ', 'so': 'ℴ' };
const BASE: Record<string, [number, number]> = { d: [0x1d538, 0x1d552], s: [0x1d49c, 0x1d4b6], b: [0x1d400, 0x1d41a], z: [0x1d468, 0x1d482] };
const styled = (t: string, k: string) => t.replace(/[A-Za-z]/g, c => HOLES[k + c] ?? String.fromCodePoint(c < 'a' ? BASE[k][0] + c.charCodeAt(0) - 65 : BASE[k][1] + c.charCodeAt(0) - 97));

const OPEN = /[([{⟨]/, CLOSE = /[)\]}⟩!]/;

export function token(text: string, plain: boolean): string {
  let out = '';
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)*)|(\p{L}+|∞|∅)|(\s+)|([\s\S])/gu)) {
    if (m[1]) out += `<mn>${m[1]}</mn>`;
    else if (m[2]) {
      const fn = /^(sin|cos|tan|cot|log|ln|lim|max|min|exp|arcsin|arccos|arctan|mod)$/.test(m[2]);
      out += plain || fn || /[À-ỹ]/.test(m[2])
        ? `<mi mathvariant="normal">${esc(m[2])}</mi>`
        : [...m[2]].map(c => `<mi>${esc(c)}</mi>`).join('');
    } else if (m[3]) out += '<mspace width="0.25em"></mspace>';
    else out += OPEN.test(m[4]) ? `<mo form="prefix" stretchy="false">${m[4]}</mo>` : CLOSE.test(m[4]) ? `<mo form="postfix" stretchy="false">${m[4]}</mo>` : `<mo>${esc(m[4].replace("'", '′'))}</mo>`;
  }
  return out;
}

const all = (e: Element | null | undefined): string => kids(e).map(conv).join('');
const arg = (e: Element, n: string) => row(all(kid(e, n)));

function conv(e: Element): string {
  switch (e.localName) {
    case 'r': {
      const rPr = kids(e).find(c => c.localName === 'rPr' && /math/.test(c.namespaceURI ?? ''));
      const plain = val(kid(rPr, 'sty')) === 'p' || !!kid(rPr, 'nor');
      const scr = val(kid(rPr, 'scr')), sty = val(kid(rPr, 'sty'));
      const k = scr === 'double-struck' ? 'd' : scr === 'script' ? 's' : sty === 'b' ? 'b' : sty === 'bi' ? 'z' : '';
      return kids(e).filter(c => c.localName === 't').map(t => token(k ? styled(t.textContent ?? '', k) : t.textContent ?? '', plain)).join('');
    }
    case 'f': {
      const type = val(kid(kid(e, 'fPr'), 'type'));
      if (type === 'lin') return arg(e, 'num') + mo('/') + arg(e, 'den');
      return `<mfrac${type === 'noBar' ? ' linethickness="0"' : ''}>${arg(e, 'num')}${arg(e, 'den')}</mfrac>`;
    }
    case 'sSup': return `<msup>${arg(e, 'e')}${arg(e, 'sup')}</msup>`;
    case 'sSub': return `<msub>${arg(e, 'e')}${arg(e, 'sub')}</msub>`;
    case 'sSubSup': return `<msubsup>${arg(e, 'e')}${arg(e, 'sub')}${arg(e, 'sup')}</msubsup>`;
    case 'sPre': return `<mmultiscripts>${arg(e, 'e')}<mprescripts></mprescripts>${arg(e, 'sub')}${arg(e, 'sup')}</mmultiscripts>`;
    case 'rad': {
      const deg = all(kid(e, 'deg'));
      return deg ? `<mroot>${arg(e, 'e')}${row(deg)}</mroot>` : `<msqrt>${arg(e, 'e')}</msqrt>`;
    }
    case 'd': {
      const p = kid(e, 'dPr');
      const beg = val(kid(p, 'begChr')) ?? '(', end = val(kid(p, 'endChr')) ?? ')', sep = val(kid(p, 'sepChr')) ?? '|';
      const items = kids(e).filter(c => c.localName === 'e').map(x => row(all(x)));
      return row((beg && mo(beg)) + items.join(mo(sep)) + (end && mo(end)));
    }
    case 'nary': {
      const p = kid(e, 'naryPr');
      const chr = val(kid(p, 'chr')) ?? '∫';
      const sub = arg(e, 'sub'), sup = arg(e, 'sup');
      const under = val(kid(p, 'limLoc')) === 'undOvr' || (!kid(p, 'limLoc') && !/[∫∮]/.test(chr));
      const [a, b] = under ? ['munderover', ''] : ['msubsup', ''];
      return `<${a}${b}><mo largeop="true">${esc(chr)}</mo>${sub}${sup}</${a}>` + arg(e, 'e');
    }
    case 'func': return arg(e, 'fName') + '<mspace width="0.17em"></mspace>' + arg(e, 'e');
    case 'limLow': return `<munder>${arg(e, 'e')}${arg(e, 'lim')}</munder>`;
    case 'limUpp': return `<mover>${arg(e, 'e')}${arg(e, 'lim')}</mover>`;
    case 'acc': {
      const map: Record<string, string> = { '\u0302': '\u0302', '\u0303': '\u0303', '\u0304': '‾', '\u0305': '‾', '\u20D7': '→', '\u0307': '˙', '\u0308': '¨' };
      const c = val(kid(kid(e, 'accPr'), 'chr')) ?? '\u0302';
      return `<mover accent="true">${arg(e, 'e')}${mo(map[c] ?? c)}</mover>`;
    }
    case 'bar': return val(kid(kid(e, 'barPr'), 'pos')) === 'top'
      ? `<mover>${arg(e, 'e')}${mo('‾')}</mover>` : `<munder>${arg(e, 'e')}${mo('_')}</munder>`;
    case 'groupChr': {
      const p = kid(e, 'groupChrPr'), c = val(kid(p, 'chr')) ?? '⏟';
      // Mũi tên phản ứng: chữ điều kiện nằm trên hoặc dưới mũi tên.
      const long = c === '→' ? '⟶' : c === '←' ? '⟵' : c;
      if (/[←→↔⇐⇒⇔⇄⇌]/.test(c)) return val(kid(p, 'pos')) === 'top' ? `<munder>${mo(long)}${arg(e, 'e')}</munder>` : `<mover>${mo(long)}${arg(e, 'e')}</mover>`;
      return val(kid(p, 'pos')) === 'top' ? `<mover>${arg(e, 'e')}${mo(c)}</mover>` : `<munder>${arg(e, 'e')}${mo(c)}</munder>`;
    }
    case 'm': return `<mtable>${kids(e).filter(c => c.localName === 'mr')
      .map(r => `<mtr>${kids(r).map(x => `<mtd>${all(x)}</mtd>`).join('')}</mtr>`).join('')}</mtable>`;
    case 'eqArr': return `<mtable columnalign="left">${kids(e).filter(c => c.localName === 'e')
      .map(x => `<mtr><mtd style="text-align:left">${all(x).replace(/<mo>&amp;<\/mo>/g, '')}</mtd></mtr>`).join('')}</mtable>`;
    case 'phant': return `<mphantom>${arg(e, 'e')}</mphantom>`;
    default:
      return /Pr$/.test(e.localName) ? '' : all(e);
  }
}

/** Dấu cộng, trừ đứng đầu hoặc ngay sau một dấu khác là dấu của số, không phải phép tính. */
const signs = (s: string) => s.replace(/(^|<mrow>|<mtd[^>]*>|<mo(?: [^>]*)?>[^<)\]}!′]*<\/mo>(?:<mspace[^>]*><\/mspace>)?)<mo>([+\-−±∓])<\/mo>/g, '$1<mo form="prefix">$2</mo>');

export function ommlToMathml(e: Element, block = false): string {
  return `<math xmlns="http://www.w3.org/1998/Math/MathML"${block ? ' display="block"' : ''}>${row(signs(conv(e)))}</math>`;
}
