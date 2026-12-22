// Eight citation styles from real metadata, plus in-text rendering of [@key] markers.
import { parseName, link } from './papers.js';
import { esc } from './text.js';
export const STYLES = { apa: 'APA 7', mla: 'MLA 9', chicago: 'Chicago 17 (author–date)', harvard: 'Harvard (Cite Them Right)', ieee: 'IEEE', vancouver: 'Vancouver', bibtex: 'BibTeX', ris: 'RIS' };
export const NUMERIC = new Set(['ieee', 'vancouver']);
const names = (p) => (p.authors || []).filter((a) => a && !/^unknown/i.test(a)).map(parseName);
const inits = (g, sep = ' ', dot = '.') => String(g).split(/[\s.]+/).filter(Boolean).map((x) => x.split('-').map((y) => y[0].toUpperCase() + dot).join('-')).join(sep);
const list = (a, and) => (a.length <= 1 ? a.join('') : a.length === 2 ? a.join(` ${and} `) : `${a.slice(0, -1).join(', ')}, ${and} ${a[a.length - 1]}`);
const end = (s) => (/[.?!]$/.test(s) ? s : `${s}.`);
const it = (s, h) => (h && s ? `<i>${esc(s)}</i>` : s);

/** Year suffixes (2024a, 2024b) for same author and year. */
export function suffixes(papers) {
  const g = new Map(); papers.forEach((p) => { const n = names(p); const k = `${n.slice(0, 3).map((x) => x.family).join('|')}|${n.length > 2}|${p.year}`; g.set(k, [...(g.get(k) || []), p]); });
  const out = new Map(); g.forEach((l) => { if (l.length > 1) [...l].sort((a, b) => a.title.localeCompare(b.title)).forEach((p, i) => out.set(p.id, String.fromCharCode(97 + (i % 26)))); }); return out;
}
export function reference(p, style = 'apa', { n = 1, suffix = '', html = false } = {}) {
  const e = html ? esc : (x) => x; const a = names(p), y = p.year || 'n.d.', ys = `${y}${suffix && !p.year ? '-' : ''}${suffix}`, T = e(p.title), V = p.venue ? it(p.venue, html) : '', url = e(link(p)), doi = p.sample ? '' : p.doi;
  const bookish = p.type === 'book' || p.type === 'thesis' || p.type === 'preprint'; const pub = e(p.publisher || '');
  const none = !a.length;
  if (style === 'bibtex') return bibtex(p); if (style === 'ris') return ris(p);
  if (style === 'mla') { const who = none ? '' : a.length === 1 ? `${e(a[0].family)}${a[0].given ? `, ${e(a[0].given)}` : ''}` : a.length === 2 ? `${e(a[0].family)}, ${e(a[0].given)}, and ${e(a[1].given)} ${e(a[1].family)}` : `${e(a[0].family)}${a[0].given ? `, ${e(a[0].given)}` : ''}, et al`; return `${who ? `${end(who)} ` : ''}“${end(T)}” ${[V || pub, p.volume && `vol. ${e(p.volume)}`, p.issue && `no. ${e(p.issue)}`, y, p.pages && `pp. ${e(p.pages)}`, url].filter(Boolean).join(', ')}.`; }
  if (style === 'chicago') { const nm = a.map((x, i) => (i ? `${e(x.given)} ${e(x.family)}`.trim() : `${e(x.family)}${x.given ? `, ${e(x.given)}` : ''}`)); const who = none ? '' : nm.length > 10 ? `${nm.slice(0, 7).join(', ')}, et al` : nm.length === 2 ? `${nm[0]}, and ${nm[1]}` : list(nm, 'and'); const src = V ? `${V}${p.volume ? ` ${e(p.volume)}` : ''}${p.issue ? ` (${e(p.issue)})` : ''}${p.pages ? `: ${e(p.pages)}` : ''}` : pub; return none ? `“${end(T)}” ${ys}. ${src ? `${end(src)} ` : ''}${url ? `${url}.` : ''}`.trim() : `${end(who)} ${ys}. “${end(T)}” ${src ? `${end(src)} ` : ''}${url ? `${url}.` : ''}`.trim(); }
  if (style === 'harvard') { const nm = a.map((x) => `${e(x.family)}${x.given ? `, ${e(inits(x.given, ''))}` : ''}`); const who = nm.length > 3 ? `${nm[0]} ${it('et al.', html)}` : nm.length === 3 ? `${nm[0]}, ${nm[1]} and ${nm[2]}` : list(nm, 'and'); const src = [V || pub, `${p.volume ? e(p.volume) : ''}${p.issue ? `(${e(p.issue)})` : ''}`, p.pages && `pp. ${e(p.pages)}`].filter(Boolean).join(', '); return `${none ? `‘${T}’` : who} (${ys})${none ? '' : ` ‘${T}’`}${src ? `, ${src}` : ''}.${url ? ` Available at: ${url}.` : ''}`; }
  if (style === 'ieee') { const nm = a.map((x) => `${e(inits(x.given))} ${e(x.family)}`.trim()); const who = nm.length > 6 ? `${nm[0]} ${it('et al.', html)}` : list(nm, 'and').replace(/^([^,]+), and /, '$1 and '); return `[${n}] ${who ? `${who}, ` : ''}“${T},” ${[V || pub, p.volume && `vol. ${e(p.volume)}`, p.issue && `no. ${e(p.issue)}`, p.pages && `pp. ${e(p.pages)}`, y].filter(Boolean).join(', ')}${doi ? `, doi: ${e(doi)}` : url ? `. [Online]. Available: ${url}` : ''}.`; }
  if (style === 'vancouver') { const nm = a.map((x) => `${e(x.family)} ${e(inits(x.given, '', '').replace(/-/g, ''))}`.trim()); const who = nm.length > 6 ? `${nm.slice(0, 6).join(', ')}, et al` : nm.join(', '); return `${n}. ${who ? `${end(who)} ` : ''}${end(T)} ${V || pub ? `${end(e(p.venue || p.publisher))} ` : ''}${y}${p.volume ? `;${e(p.volume)}${p.issue ? `(${e(p.issue)})` : ''}` : ''}${p.pages ? `:${e(p.pages.replace('–', '-'))}` : ''}.${doi ? ` doi: ${e(doi)}` : url ? ` Available from: ${url}` : ''}`; }
  const nm = a.map((x) => `${e(x.family)}${x.given ? `, ${e(inits(x.given))}` : ''}`); const who = nm.length > 20 ? `${nm.slice(0, 19).join(', ')}, … ${nm[nm.length - 1]}` : nm.length === 2 ? `${nm[0]}, & ${nm[1]}` : list(nm, '&');
  const TT = bookish ? it(p.title, html) : T; const src = p.venue && !(bookish && p.type !== 'book') ? `${V}${p.volume ? `, ${it(p.volume, html)}` : ''}${p.issue ? `(${e(p.issue)})` : ''}${p.pages ? `, ${e(p.pages)}` : ''}` : pub || V;
  return none ? `${end(TT)} (${ys}). ${src ? `${end(src)} ` : ''}${url}`.trim() : `${end(who)} (${ys}). ${end(TT)} ${src ? `${end(src)} ` : ''}${url}`.trim();
}
const bibEsc = (s) => String(s).replace(/[{}]/g, '').replace(/([&%$#_])/g, '\\$1');
export function citeKey(p) { const n = names(p)[0]; const f = (n ? n.family : 'anon').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return `${f || 'anon'}${p.year || 'nd'}`; }
export function bibtex(p) {
  const kind = { conference: 'inproceedings', book: 'book', thesis: 'phdthesis', preprint: 'misc' }[p.type] || 'article'; const a = names(p);
  const f = [['title', `{${bibEsc(p.title)}}`], ['author', a.map((x) => (x.given ? `${x.family}, ${x.given}` : `{${x.family}}`)).join(' and ')], [kind === 'inproceedings' ? 'booktitle' : kind === 'book' ? 'publisher' : kind === 'phdthesis' ? 'school' : kind === 'misc' ? 'howpublished' : 'journal', bibEsc(p.venue || p.publisher || '')], ['year', p.year || ''], ['volume', p.volume], ['number', p.issue], ['pages', (p.pages || '').replace('–', '--')], ['doi', p.sample ? '' : p.doi], ['url', p.doi || p.sample ? '' : link(p)], ['note', p.sample ? 'SAMPLE DATA, not a citable record' : '']];
  return `@${kind}{${p.key || citeKey(p)},\n${f.filter(([, v]) => v).map(([k, v]) => `  ${k} = {${v}}`).join(',\n')}\n}`;
}
export function ris(p) {
  const L = [['TY', { conference: 'CONF', book: 'BOOK', thesis: 'THES', preprint: 'RPRT' }[p.type] || 'JOUR'], ...names(p).map((x) => ['AU', x.given ? `${x.family}, ${x.given}` : x.family]), ['TI', p.title], ['T2', p.venue], ['PY', p.year || ''], ['VL', p.volume], ['IS', p.issue]];
  const [sp, ep] = String(p.pages || '').split(/[–-]+/); L.push(['SP', sp], ['EP', ep], ['PB', p.publisher], ['DO', p.sample ? '' : p.doi], ['UR', link(p)], ['AB', p.abstract], ['N1', p.sample ? 'SAMPLE DATA, not a citable record' : ''], ['ID', p.key || citeKey(p)]);
  return `${L.filter(([, v]) => v).map(([k, v]) => `${k}  - ${String(v).replace(/\s*\n\s*/g, ' ')}`).join('\r\n')}\r\nER  - \r\n`;
}
/** In-text citation for a group of papers. order: Map(id → number) for numeric styles. */
export function inText(papers, style, { order, suffix = new Map() } = {}) {
  if (style === 'bibtex') return `\\cite{${papers.map((p) => p.key || citeKey(p)).join(',')}}`;
  if (style === 'ris') return `{${papers.map((p) => `${names(p)[0]?.family || p.title.split(' ')[0]}, ${p.year || 'n.d.'}`).join('; ')}}`;
  if (NUMERIC.has(style)) { const ns = papers.map((p) => order?.get(p.id) || '?').sort((a, b) => a - b); return style === 'ieee' ? ns.map((x) => `[${x}]`).join(', ') : `(${ns.join(',')})`; }
  const one = (p) => {
    const n = names(p).map((x) => x.family), y = `${p.year || 'n.d.'}${suffix.get(p.id) || ''}`, ttl = `“${p.title.split(/\s+/).slice(0, 4).join(' ')}”`;
    if (style === 'mla') return !n.length ? ttl : n.length === 1 ? n[0] : n.length === 2 ? `${n[0]} and ${n[1]}` : `${n[0]} et al.`;
    if (style === 'chicago') return `${!n.length ? ttl : n.length <= 3 ? list(n, 'and') : `${n[0]} et al.`} ${y}`;
    if (style === 'harvard') return `${!n.length ? ttl : n.length <= 3 ? (n.length === 3 ? `${n[0]}, ${n[1]} and ${n[2]}` : list(n, 'and')) : `${n[0]} et al.`}, ${y}`;
    return `${!n.length ? ttl : n.length === 1 ? n[0] : n.length === 2 ? `${n[0]} & ${n[1]}` : `${n[0]} et al.`}, ${y}`;
  };
  return `(${papers.map(one).join('; ')})`;
}
const MARK = /\[(@[\p{L}\p{N}_:-]+(?:\s*;\s*@[\p{L}\p{N}_:-]+)*)\]/gu;
export const markerKeys = (text) => [...String(text || '').matchAll(MARK)].flatMap((m) => m[1].split(/\s*;\s*/).map((x) => x.slice(1)));
/** Replace [@key; @key2] with styled citations. Unknown keys stay visible so nothing disappears silently. */
export function renderCitations(text, byKey, style, ctx, wrap = (s) => s) {
  return String(text || '').replace(MARK, (m, g) => { const ks = g.split(/\s*;\s*/).map((x) => x.slice(1)), ps = ks.map((k) => byKey.get(k)).filter(Boolean); return ps.length === ks.length ? wrap(inText(ps, style, ctx), ps) : m; });
}
/** Order papers for the reference list: by first appearance (numeric) or alphabetically. */
export function bibliography(papers, orderedKeys, style) {
  const byKey = new Map(papers.map((p) => [p.key, p])); const seen = new Set(); const first = orderedKeys.map((k) => byKey.get(k)).filter((p) => p && !seen.has(p.id) && seen.add(p.id)); const rest = papers.filter((p) => !seen.has(p.id));
  const alpha = (l) => [...l].sort((a, b) => (names(a)[0]?.family || a.title).localeCompare(names(b)[0]?.family || b.title) || (a.year || 0) - (b.year || 0));
  const l = NUMERIC.has(style) ? [...first, ...alpha(rest)] : alpha([...first, ...rest]);
  return { list: l, order: new Map(l.map((p, i) => [p.id, i + 1])), suffix: suffixes(l), byKey };
}
