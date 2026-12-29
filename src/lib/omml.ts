/** Công thức Word (OMML) → MathML, trình duyệt vẽ trực tiếp. */
import { esc } from './rich.ts';

const kids = (e: Element | null | undefined) => (e ? [...e.children] : []);
const kid = (e: Element | null | undefined, n: string) => kids(e).find(c => c.localName === n);
const val = (e: Element | undefined) => (e ? [...e.attributes].find(a => a.localName === 'val')?.value : undefined);
const row = (s: string) => `<mrow>${s}</mrow>`;
const mo = (c: string, stretchy = true) => `<mo stretchy="${stretchy}">${esc(c)}</mo>`;

function token(text: string, plain: boolean): string {
  let out = '';
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)*)|(\p{L}+)|(\s+)|([\s\S])/gu)) {
    if (m[1]) out += `<mn>${m[1]}</mn>`;
    else if (m[2]) {
      const fn = /^(sin|cos|tan|cot|log|ln|lim|max|min|exp|arcsin|arccos|arctan|mod)$/.test(m[2]);
      out += plain || fn || /[À-ỹ]/.test(m[2])
        ? `<mi mathvariant="normal">${esc(m[2])}</mi>`
        : [...m[2]].map(c => `<mi>${esc(c)}</mi>`).join('');
    } else if (m[3]) out += '<mspace width="0.25em"></mspace>';
    else out += `<mo>${esc(m[4])}</mo>`;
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
      return kids(e).filter(c => c.localName === 't').map(t => token(t.textContent ?? '', plain)).join('');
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
      const map: Record<string, string> = { '\u0302': '^', '\u0303': '~', '\u0304': '¯', '\u0305': '¯', '\u20D7': '→', '\u0307': '˙', '\u0308': '¨' };
      const c = val(kid(kid(e, 'accPr'), 'chr')) ?? '\u0302';
      return `<mover accent="true">${arg(e, 'e')}${mo(map[c] ?? c)}</mover>`;
    }
    case 'bar': return val(kid(kid(e, 'barPr'), 'pos')) === 'top'
      ? `<mover>${arg(e, 'e')}${mo('¯')}</mover>` : `<munder>${arg(e, 'e')}${mo('_')}</munder>`;
    case 'groupChr': {
      const p = kid(e, 'groupChrPr'), c = val(kid(p, 'chr')) ?? '⏟';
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

export function ommlToMathml(e: Element, block = false): string {
  return `<math xmlns="http://www.w3.org/1998/Math/MathML"${block ? ' display="block"' : ''}>${row(conv(e))}</math>`;
}
