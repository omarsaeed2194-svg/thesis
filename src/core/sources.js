// The five literature sources. Every operation goes through /api/source first (so keys stay on the server);
// if that function is not deployed, keyless sources are called directly from the browser.
import { makePaper, normType, cleanDoi, dedupe } from './papers.js';
import { keywordQuery, booleanQuery, conceptsOf } from './text.js';

export const SOURCES = { openalex: 'OpenAlex', crossref: 'Crossref', epmc: 'Europe PMC', s2: 'Semantic Scholar', core: 'CORE' };
const OA_FIELDS = 'id,doi,display_name,publication_year,type,cited_by_count,is_retracted,open_access,best_oa_location,primary_location,biblio,authorships,abstract_inverted_index,referenced_works,keywords,topics';
const S2_FIELDS = 'title,abstract,year,authors,venue,citationCount,isOpenAccess,openAccessPdf,externalIds,url,publicationTypes,journal';
const oaShort = (s) => String(s || '').replace(/^https?:\/\/openalex\.org\//i, '');

/** op + params → upstream URL. Shared by the serverless proxy and the browser fallback, and it is the proxy's allow-list. */
export function buildUrl(source, op, a = {}) {
  const q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)).toString();
  const rows = String(Math.max(1, Math.min(100, Number(a.rows) || 25)));
  const s = (v, n = 1500) => String(v || '').slice(0, n);
  if (source === 'openalex') {
    const base = 'https://api.openalex.org/works';
    if (op === 'search') return `${base}?${q({ search: s(a.q), 'per-page': rows, select: OA_FIELDS })}`;
    if (op === 'doi') { const d = s(a.doi, 6000).split('|').map(cleanDoi).filter((x) => x && !/[|,]/.test(x)).slice(0, 50); return d.length ? `${base}?${q({ filter: `doi:${d.join('|')}`, 'per-page': '50', select: OA_FIELDS })}` : ''; }
    if (op === 'ids') { const d = s(a.ids, 3000).split('|').filter((x) => /^W\d+$/.test(x)).slice(0, 50); return d.length ? `${base}?${q({ filter: `ids.openalex:${d.join('|')}`, 'per-page': '50', select: OA_FIELDS })}` : ''; }
    if (op === 'citing' && /^W\d+$/.test(a.id)) return `${base}?${q({ filter: `cites:${a.id}`, sort: 'cited_by_count:desc', 'per-page': rows, select: OA_FIELDS })}`;
  }
  if (source === 'crossref') {
    if (op === 'search') return `https://api.crossref.org/works?${q({ 'query.bibliographic': s(a.q), rows })}`;
    if (op === 'doi' && cleanDoi(a.doi)) return `https://api.crossref.org/works/${encodeURIComponent(cleanDoi(a.doi))}`;
  }
  if (source === 'epmc') {
    const base = 'https://www.ebi.ac.uk/europepmc/webservices/rest';
    if (op === 'search') return `${base}/search?${q({ query: s(a.q, 3000), format: 'json', resultType: 'core', pageSize: rows })}`;
    if ((op === 'references' || op === 'citations') && /^[A-Z]{3}\/[A-Z0-9]+$/i.test(a.id)) return `${base}/${a.id}/${op}?${q({ format: 'json', page: '1', pageSize: rows })}`;
  }
  if (source === 's2' && op === 'search') return `https://api.semanticscholar.org/graph/v1/paper/search?${q({ query: s(a.q, 300), limit: rows, fields: S2_FIELDS })}`;
  if (source === 'core' && op === 'search') return `https://api.core.ac.uk/v3/search/works?${q({ q: s(a.q), limit: rows })}`;
  return '';
}

/* ---------------- response → paper ---------------- */
export function invertAbstract(idx) {
  if (!idx || typeof idx !== 'object') return '';
  const w = []; for (const [k, pos] of Object.entries(idx)) if (Array.isArray(pos)) pos.forEach((i) => { w[i] = k; });
  return w.filter(Boolean).join(' ');
}
const parse = {
  openalex: (d) => (d.results || (d.id ? [d] : [])).filter((x) => x.display_name).map((x) => {
    const src = x.primary_location?.source; const au = x.authorships || [];
    const pages = [x.biblio?.first_page, x.biblio?.last_page].filter(Boolean);
    return makePaper({
      id: oaShort(x.id), oaId: oaShort(x.id), title: x.display_name, authors: au.map((a) => a.author?.display_name), year: x.publication_year, venue: src?.display_name || '', type: normType(x.type),
      citations: x.cited_by_count, citedAt: 'OpenAlex', doi: x.doi, url: x.primary_location?.landing_page_url || x.id, pdf: x.best_oa_location?.pdf_url || x.open_access?.oa_url, oa: x.open_access?.is_oa,
      abstract: invertAbstract(x.abstract_inverted_index), volume: x.biblio?.volume, issue: x.biblio?.issue, pages: [...new Set(pages)].join('–'), publisher: src?.host_organization_name,
      refs: Array.isArray(x.referenced_works) ? x.referenced_works.map(oaShort) : null, concepts: [...new Set([...(x.keywords || []).map((k) => k.display_name), ...(x.topics || []).slice(0, 2).map((k) => k.display_name)].filter(Boolean))].slice(0, 8),
      countries: [...new Set(au.flatMap((a) => a.countries || []))], institutions: [...new Set(au.flatMap((a) => (a.institutions || []).map((i) => i.display_name)).filter(Boolean))].slice(0, 6), retracted: x.is_retracted, sources: ['OpenAlex'],
    });
  }),
  crossref: (d) => { const m = d.message || {}; return (m.items || (m.DOI ? [m] : [])).filter((x) => x.title?.[0] && x.type !== 'component').map((x) => makePaper({
    title: x.title[0] + (x.subtitle?.[0] && !x.title[0].includes(x.subtitle[0]) ? `: ${x.subtitle[0]}` : ''), authors: (x.author || []).map((a) => (a.family ? `${a.family}${a.given ? `, ${a.given}` : ''}` : a.name)), year: (x['published-print'] || x['published-online'] || x.issued || x.created)?.['date-parts']?.[0]?.[0],
    venue: x['container-title']?.[0] || '', type: normType(x.type), citations: x['is-referenced-by-count'], citedAt: 'Crossref', doi: x.DOI, url: x.URL,
    // A licence URL alone is not proof of open access; only Creative Commons licences are treated as OA.
    oa: (x.license || []).some((l) => /creativecommons\.org/i.test(l.URL || '')) ? true : null, abstract: x.abstract, volume: x.volume, issue: x.issue, pages: x.page?.replace('-', '–'), publisher: x.publisher, sources: ['Crossref'],
  })); },
  epmc: (d) => (d.resultList?.result || d.referenceList?.reference || d.citationList?.citation || []).filter((x) => x.title).map((x) => makePaper({
    epmc: x.id && x.source ? `${x.source}/${x.id}` : '', title: String(x.title).replace(/\.$/, ''), authors: (x.authorList?.author || []).map((a) => (a.lastName ? `${a.lastName}, ${a.firstName || a.initials || ''}`.replace(/, $/, '') : a.fullName || a.collectiveName)).filter(Boolean).concat(x.authorList ? [] : String(x.authorString || '').replace(/\.$/, '').split(/,\s*/).filter(Boolean)),
    year: x.pubYear, venue: x.journalInfo?.journal?.title || x.journalAbbreviation || x.bookOrReportDetails?.publisher || '', type: normType([].concat(x.pubTypeList?.pubType || x.citationType || '').join(' ')), citations: x.citedByCount, citedAt: 'Europe PMC', doi: x.doi,
    url: x.id && x.source ? `https://europepmc.org/article/${x.source}/${x.id}` : '', pdf: (x.fullTextUrlList?.fullTextUrl || []).find((f) => f.documentStyle === 'pdf' && /open|free/i.test(f.availability || ''))?.url, oa: x.isOpenAccess ? x.isOpenAccess === 'Y' : null, abstract: x.abstractText,
    volume: x.journalInfo?.volume || x.volume, issue: x.journalInfo?.issue || x.issue, pages: x.pageInfo, sources: ['Europe PMC'],
  })),
  s2: (d) => (d.data || []).filter((x) => x.title).map((x) => makePaper({
    title: x.title, authors: (x.authors || []).map((a) => a.name), year: x.year, venue: x.venue || x.journal?.name, type: normType((x.publicationTypes || []).join(' ')), citations: x.citationCount, citedAt: 'Semantic Scholar', doi: x.externalIds?.DOI, url: x.url, pdf: x.openAccessPdf?.url, oa: x.isOpenAccess, abstract: x.abstract, volume: x.journal?.volume, pages: x.journal?.pages, sources: ['Semantic Scholar'],
  })),
  core: (d) => (d.results || []).filter((x) => x.title).map((x) => makePaper({
    title: x.title, authors: (x.authors || []).map((a) => a.name), year: x.yearPublished, venue: x.journals?.[0]?.title || x.publisher || '', type: normType(x.documentType), citations: x.citationCount ?? null, citedAt: 'CORE', doi: x.doi, url: x.links?.find((l) => l.type === 'display')?.url || x.downloadUrl, pdf: x.downloadUrl, oa: true, abstract: x.abstract, publisher: x.publisher, sources: ['CORE'],
  })),
};
export const parseResponse = (source, data) => parse[source](data || {});
const totalOf = (source, d) => d.meta?.count ?? d.message?.['total-results'] ?? d.hitCount ?? d.total ?? d.totalHits ?? null;

/* ---------------- fetching ---------------- */
export class SourceError extends Error { constructor(kind, msg) { super(msg || kind); this.kind = kind; } }
const kindOf = (st) => (st === 429 ? 'rate' : st === 401 || st === 403 ? 'key' : st === 404 ? 'notfound' : 'http');
let proxy = null; // null = unknown, true/false once tested

async function getJson(url, ms) {
  const c = new AbortController(); const tm = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { signal: c.signal, headers: { Accept: 'application/json' } }); } catch (e) { throw new SourceError(e.name === 'AbortError' ? 'timeout' : 'network', e.message); } finally { clearTimeout(tm); }
}
export async function call(source, op, args = {}) {
  if (proxy !== false) {
    const r = await getJson(`/api/source?${new URLSearchParams({ source, op, ...args })}`, 25000).catch((e) => { if (proxy) throw e; return null; });
    if (r && /json/.test(r.headers.get('content-type') || '')) {
      proxy = true; const d = await r.json().catch(() => ({}));
      if (r.ok && !d.failed) return d;
      throw new SourceError(d.kind || kindOf(r.status), d.error || `HTTP ${r.status}`);
    }
    if (proxy === null) proxy = false;
  }
  if (source === 'core') throw new SourceError('key', 'CORE needs a server key');
  const url = buildUrl(source, op, args); if (!url) throw new SourceError('bad', 'Unsupported request');
  const r = await getJson(url, 20000);
  if (!r.ok) throw new SourceError(kindOf(r.status), `HTTP ${r.status}`);
  return r.json();
}
export const fetchPapers = async (source, op, args) => parseResponse(source, await call(source, op, args));

async function searchOne(source, question) {
  const concepts = conceptsOf(question), kw = keywordQuery(question), bool = booleanQuery(concepts);
  const run = async (q, rows) => { const d = await call(source, 'search', { q, rows }); return { papers: parseResponse(source, d), total: totalOf(source, d) }; };
  if (source === 'openalex') {
    // Two passes: plain keywords, then synonyms, so "working from home" is found when you ask about "remote work".
    const rs = await Promise.allSettled([bool ? run(bool, 40) : null, run(kw, 30)].filter(Boolean));
    const ok = rs.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    if (!ok.length) throw rs[0].reason;
    const seen = new Set(); const papers = ok.flatMap((r) => r.papers).filter((p) => !seen.has(p.id) && seen.add(p.id));
    return { papers, total: Math.max(...ok.map((r) => r.total || 0)) };
  }
  if (source === 'epmc') { const b = booleanQuery(concepts, (x) => `TITLE_ABS:${x}`); return run(b || kw, 25); }
  if (source === 's2') return run(kw, 30);
  if (source === 'core') return run(bool || kw, 20);
  return run(kw, 30);
}
/** Search the chosen sources in parallel. Failures are reported per source, never hidden. */
export async function searchAll(question, list, onProgress) {
  const stats = [];
  const parts = await Promise.all(list.map(async (s) => {
    const t0 = Date.now();
    try { const r = await searchOne(s, question); const st = { source: s, ok: true, count: r.papers.length, total: r.total, ms: Date.now() - t0 }; stats.push(st); onProgress?.(st); return r.papers; } catch (e) { const st = { source: s, ok: false, kind: e.kind || 'http', error: e.message, ms: Date.now() - t0 }; stats.push(st); onProgress?.(st); return []; }
  }));
  const raw = parts.flat();
  stats.sort((a, b) => list.indexOf(a.source) - list.indexOf(b.source));
  return { papers: dedupe(raw), raw: raw.length, stats, at: Date.now() };
}
export async function resolveDoi(doi) {
  const d = cleanDoi(doi); if (!d) throw new SourceError('bad', 'Not a DOI');
  const [p] = await fetchPapers('crossref', 'doi', { doi: d });
  if (!p) throw new SourceError('notfound', 'DOI not found');
  return p;
}
/** Fill refs / OpenAlex ids for papers that came from other sources, matched by DOI. */
export async function enrich(papers) {
  const need = papers.filter((p) => p.doi && !p.sample && (!p.oaId || !p.refs)); const out = [];
  for (let i = 0; i < need.length; i += 50) out.push(...await fetchPapers('openalex', 'doi', { doi: need.slice(i, i + 50).map((p) => p.doi).join('|') }));
  return out;
}
export async function snowball(p, dir, rows = 25) {
  let base = p; const errors = [];
  if (!base.oaId && base.doi) { try { const [o] = await fetchPapers('openalex', 'doi', { doi: base.doi }); if (o) base = { ...base, oaId: o.oaId, refs: o.refs }; } catch (e) { errors.push(e); } }
  if (base.oaId) {
    try {
      if (dir === 'citing') return { via: 'OpenAlex', base, papers: await fetchPapers('openalex', 'citing', { id: base.oaId, rows }) };
      if (!base.refs) { const [o] = await fetchPapers('openalex', 'ids', { ids: base.oaId }); base.refs = o?.refs || []; }
      const ids = (base.refs || []).slice(0, 100); const got = [];
      for (let i = 0; i < ids.length; i += 50) got.push(...await fetchPapers('openalex', 'ids', { ids: ids.slice(i, i + 50).join('|') }));
      if (got.length) return { via: 'OpenAlex', base, papers: got, listed: base.refs.length };
    } catch (e) { errors.push(e); }
  }
  let ep = base.epmc;
  if (!ep && base.doi) { try { ep = (await fetchPapers('epmc', 'search', { q: `DOI:"${base.doi}"`, rows: 1 }))[0]?.epmc; } catch (e) { errors.push(e); } }
  if (ep) { try { return { via: 'Europe PMC', base, papers: await fetchPapers('epmc', dir === 'citing' ? 'citations' : 'references', { id: ep, rows }) }; } catch (e) { errors.push(e); } }
  if (errors.length) throw errors[0];
  return { via: '', base, papers: [] };
}
