// Import parsing. Nothing is invented: missing fields stay empty and entries without a title or DOI are reported as failed.
import { makePaper, normType, cleanDoi, Index, mergeInto } from './papers.js';
import { stripTags } from './text.js';

const TEX = { "\\'": '\u0301', '\\`': '\u0300', '\\"': '\u0308', '\\^': '\u0302', '\\~': '\u0303', '\\c': '\u0327', '\\v': '\u030c', '\\=': '\u0304' };
const untex = (s) => String(s || '').replace(/(\\['`"^~=]|\\[cv](?=[\s{]))\s*\{?\s*\\?([a-zA-Z])\}?/g, (m, a, l) => (l + (TEX[a] || '')).normalize('NFC')).replace(/\\ss\b/g, 'ß').replace(/\\o\b/g, 'ø').replace(/\\([&%$#_])/g, '$1').replace(/[{}]/g, '').replace(/~/g, ' ').replace(/--+/g, '–').replace(/\s+/g, ' ').trim();
export function parseBibtex(text) {
  const out = []; const re = /@(\w+)\s*[{(]/g; let m;
  while ((m = re.exec(text))) {
    if (/^(comment|string|preamble)$/i.test(m[1])) continue;
    let i = re.lastIndex, depth = 1; while (i < text.length && depth) { const c = text[i]; if (c === '\\') i++; else if (c === '{') depth++; else if (c === '}') depth--; i++; }
    const body = text.slice(re.lastIndex, i - 1); re.lastIndex = i; const f = {}; let j = body.indexOf(','); const key = body.slice(0, j < 0 ? body.length : j).trim();
    while (j >= 0 && j < body.length) {
      const h = /^[\s,]*([\w-]+)\s*=\s*/.exec(body.slice(j)); if (!h) break; j += h[0].length; let v = '';
      const read = () => { if (body[j] === '{') { let d = 1, k = j + 1; while (k < body.length && d) { if (body[k] === '\\') k++; else if (body[k] === '{') d++; else if (body[k] === '}') d--; k++; } v += body.slice(j + 1, k - 1); j = k; } else if (body[j] === '"') { let k = j + 1, d = 0; while (k < body.length && (body[k] !== '"' || d)) { if (body[k] === '\\') k++; else if (body[k] === '{') d++; else if (body[k] === '}') d--; k++; } v += body.slice(j + 1, k); j = k + 1; } else { const k = /^[^,\s#]+/.exec(body.slice(j)); if (k) { v += k[0]; j += k[0].length; } } };
      read(); let c; while ((c = /^\s*#\s*/.exec(body.slice(j)))) { j += c[0].length; read(); }
      f[h[1].toLowerCase()] = v; const n = body.indexOf(',', j); j = n;
    }
    if (!f.title && !f.doi) { out.push({ error: 'no title', label: key || m[0] }); continue; }
    out.push({ paper: makePaper({ title: untex(f.title), authors: untex((f.author || '').replace(/\s+and\s+/gi, ' \u0001 ')).split('\u0001').map((x) => x.trim()).filter((x) => x && x !== 'others'), year: (f.year || f.date || '').match(/\d{4}/)?.[0], venue: untex(f.journal || f.journaltitle || f.booktitle || f.school || f.publisher), type: normType({ inproceedings: 'conference', phdthesis: 'thesis', mastersthesis: 'thesis', misc: 'preprint', techreport: 'report', incollection: 'book' }[m[1].toLowerCase()] || m[1]), doi: f.doi || f.url, url: f.url, volume: untex(f.volume), issue: untex(f.number), pages: untex(f.pages).replace(/(\d)-(\d)/, '$1–$2'), publisher: untex(f.publisher), abstract: untex(f.abstract), sources: ['Imported'] }) });
  }
  return out;
}
export function parseRis(text) {
  const out = []; let r = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9])\s{1,2}-\s?(.*)$/.exec(line); if (!m) { if (r && line.trim() && r._l) r[r._l][r[r._l].length - 1] += ` ${line.trim()}`; continue; }
    const [, k, v] = m; if (k === 'TY') { r = { TY: [v] }; continue; } if (!r) continue;
    if (k === 'ER') {
      const g = (...ks) => ks.map((x) => r[x]?.[0]).find(Boolean) || ''; const title = g('TI', 'T1', 'CT');
      if (!title && !g('DO')) out.push({ error: 'no title', label: 'RIS record' });
      else out.push({ paper: makePaper({ title, authors: [...(r.AU || []), ...(r.A1 || [])], year: g('PY', 'Y1', 'DA').match(/\d{4}/)?.[0], venue: g('T2', 'JO', 'JF', 'JA', 'BT'), type: normType({ JOUR: 'journal', CONF: 'conference', CPAPER: 'conference', THES: 'thesis', BOOK: 'book', CHAP: 'chapter', RPRT: 'report' }[r.TY[0].trim()] || 'journal'), doi: g('DO', 'M3'), url: g('UR', 'L2'), volume: g('VL'), issue: g('IS'), pages: [g('SP'), g('EP')].filter(Boolean).join('–'), publisher: g('PB'), abstract: g('AB', 'N2'), sources: ['Imported'] }) });
      r = null; continue;
    }
    (r[k] ||= []).push(v.trim()); r._l = k;
  }
  return out;
}
export function parseCsvRows(text) {
  const s = text.replace(/^\uFEFF/, ''); const head = s.split('\n')[0]; const d = [',', ';', '\t'].map((x) => [head.split(x).length, x]).sort((a, b) => b[0] - a[0])[0][1];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; } else if (c === '"') q = true; else if (c === d) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += c; }
  if (cell || row.length) { row.push(cell); rows.push(row); } return rows.filter((r) => r.some((c) => c.trim()));
}
export function parseCsv(text) {
  const rows = parseCsvRows(text); const H = rows[0].map((h) => h.trim().toLowerCase()); const col = (...n) => H.findIndex((h) => n.some((x) => h === x || h.startsWith(x))); const C = { title: col('title', 'article title', 'document title', 'العنوان'), authors: col('author', 'المؤلف'), year: col('year', 'publication year', 'date', 'السنة'), venue: col('venue', 'journal', 'source title', 'publication title', 'المجلة'), doi: col('doi'), abs: col('abstract', 'الملخص'), url: col('url', 'link'), cites: col('citations', 'cited by', 'times cited') };
  return rows.slice(1).map((r, i) => { const g = (k) => (C[k] >= 0 ? (r[C[k]] || '').trim() : ''); if (!g('title') && !g('doi')) return { error: 'no title', label: `Row ${i + 2}` }; const a = g('authors'); return { paper: makePaper({ title: g('title'), authors: (/;/.test(a) ? a.split(';') : / and /i.test(a) ? a.split(/ and /i) : a.split(/,\s+(?=[A-Z][a-z]+\s)/)).map((x) => x.trim()), year: g('year').match(/\d{4}/)?.[0], venue: g('venue'), doi: g('doi'), url: g('url'), abstract: g('abs'), citations: /^\d+$/.test(g('cites')) ? g('cites') : null, citedAt: 'Imported', sources: ['Imported'] }), needsTitle: !g('title') }; });
}
/** Google Scholar style: "Authors - Venue, Year - publisher" lines, or plain formatted references. */
export function parsePlain(text) {
  const L = text.split(/\r?\n/).map((x) => x.trim()); const out = [], used = new Set();
  L.forEach((l, i) => { const m = /^(.+?)\s+[-–]\s+(?:(.+?),\s*)?((?:19|20)\d{2})\s*(?:[-–]\s*(.+))?$/.exec(l); if (m && i && L[i - 1] && !used.has(i - 1)) { used.add(i); used.add(i - 1); const cited = L.slice(i, i + 8).join(' ').match(/(?:Cited by|تم الاقتباس في عدد)\s*:?\s*(\d+)/i); out.push({ paper: makePaper({ title: L[i - 1].replace(/^\[(?:PDF|HTML|BOOK|CITATION|B|C)\](?:\[[BC]\])?\s*/i, ''), authors: m[1].replace(/…/g, '').split(',').map((x) => x.trim().replace(/^([A-Z]{1,3})\s+(.+)$/, (_, a, b) => `${b}, ${a.split('').join('. ')}.`)).filter(Boolean), year: m[3], venue: (m[2] || '').replace(/…/g, '').trim(), citations: cited ? +cited[1] : null, citedAt: 'Google Scholar paste', sources: ['Imported'] }) }); } });
  if (out.length) return out;
  return text.split(/\r?\n\s*\r?\n|\r?\n/).map((x) => x.trim()).filter(Boolean).map((r) => {
    let m = /^(.+?)\s*\(((?:19|20)\d{2})[a-z]?(?:,[^)]*)?\)[.,]?\s*(?:[‘“"'])?(.+?)[.?!’”"']+\s+(.*)$/.exec(r); const doi = cleanDoi(r);
    if (m) return { paper: makePaper({ title: m[3], authors: m[1].replace(/&|\band\b/g, ',').split(/,\s*(?=[\p{Lu}][\p{L}'-]+,)/u).map((a) => a.replace(/[,\s]+$/, '')), year: m[2], venue: m[4].split(/,|\d|https?:/)[0].trim().replace(/\.$/, ''), doi, sources: ['Imported'] }) };
    m = /^(.+?)[.,]\s*[“"](.+?)[.,]?[”"][.,]?\s*(.*)$/.exec(r); if (m) return { paper: makePaper({ title: m[2], authors: m[1].split(/,\s*(?:and\s+)?|\s+and\s+/).slice(0, 12), year: m[3].match(/\b(?:19|20)\d{2}\b/)?.[0], venue: m[3].split(/,|\d/)[0].trim(), doi, sources: ['Imported'] }) };
    return { error: 'unrecognised', label: r.slice(0, 80) };
  });
}
export function detectFormat(text, filename = '') {
  const s = text.trim(); if (/\.bib$/i.test(filename) || /^\s*@\w+\s*[{(]/m.test(s)) return 'bibtex'; if (/\.ris$/i.test(filename) || /^TY\s{1,2}-/m.test(s)) return 'ris';
  const lines = s.split(/\r?\n/).filter((l) => l.trim()); if (lines.length && lines.every((l) => /^\s*(?:doi:?\s*|https?:\/\/(?:dx\.)?doi\.org\/)?10\.\d{3,9}\/?\S*[,;]?\s*$/i.test(l))) return 'doi';
  if (/\.csv$/i.test(filename) || (/title|doi|العنوان/i.test(lines[0] || '') && /[,;\t]/.test(lines[0]) && lines.length > 1)) return 'csv'; return 'plain';
}
/** Parse + resolve + dedupe. resolver(doi) must return a paper or throw. */
export async function runImport(text, { filename = '', existing = [], resolver, onProgress } = {}) {
  // Mixed pastes: BibTeX/RIS blocks followed by loose DOI lines are handled in one go.
  const rep = { format: detectFormat(text, filename), added: [], duplicates: [], failed: [] }; const loose = []; let main = text;
  if (['bibtex', 'ris'].includes(rep.format)) { main = text.split(/\r?\n/).filter((l) => { if (/^\s*(?:doi:?\s*|https?:\/\/(?:dx\.)?doi\.org\/)?10\.\d{3,9}\/\S+\s*$/i.test(l)) { loose.push(l.trim()); return false; } return true; }).join('\n'); if (loose.length) rep.format += '+doi'; }
  const items = rep.format.startsWith('bibtex') ? parseBibtex(main) : rep.format.startsWith('ris') ? parseRis(main) : rep.format === 'csv' ? parseCsv(text) : rep.format === 'doi' ? text.split(/\s+/).filter(Boolean).map((l) => ({ doi: l })) : parsePlain(text);
  loose.forEach((l) => items.push({ doi: l })); const idx = new Index(existing); let i = 0;
  for (const it of items) {
    onProgress?.(++i, items.length); if (it.error) { rep.failed.push({ label: it.label, reason: it.error }); continue; } let p = it.paper;
    if (it.doi || it.needsTitle || p?.title === 'Untitled') { const d = cleanDoi(it.doi || p.doi); if (!d) { rep.failed.push({ label: it.doi || 'record', reason: 'bad doi' }); continue; } const known = idx.find({ doi: d, title: '', id: '' }); if (known) { rep.duplicates.push({ paper: known, label: d }); continue; }
      try { p = await resolver(d); p = { ...p, sources: [...new Set([...p.sources, 'Imported'])] }; } catch (e) { rep.failed.push({ label: d, reason: e.kind === 'notfound' ? 'doi not found' : e.kind || 'network' }); continue; } }
    p.title = stripTags(p.title); const hit = idx.find(p); if (hit) { mergeInto(hit, { ...p, sources: [] }); rep.duplicates.push({ paper: hit, label: p.title }); } else { p.origin = 'import'; rep.added.push(p); idx.add(p); }
  }
  return rep;
}
