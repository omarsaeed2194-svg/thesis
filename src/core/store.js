// Versioned, serialisable state. v1 (scholarpulse_v1) is read once, migrated, and left untouched as a backup.
import { t } from './i18n.js';
import { uid } from './text.js';
import { makePaper, cleanDoi, PLACEHOLDER, cleanAbstract } from './papers.js';
import { citeKey } from './cite.js';
import { DEFAULT_WEIGHTS, DEFAULT_FILTERS } from './analysis.js';
import { EMPTY_MODEL } from './model.js';

export const KEY = 'scholarpulse_v2', KEY_V1 = 'scholarpulse_v1', KEY_GEMINI = 'scholarpulse_gemini_api_key', KEY_FB = 'scholarpulse_firebase_config';
export const BINDINGS = { bottle: '#1f4e48', navy: '#23406e', oxblood: '#6e2331', aubergine: '#553063', umber: '#5e4426', graphite: '#38404f' };
export const SECTIONS = [['1. Title & Abstract', '١. العنوان والملخص'], ['2. Introduction & Problem Statement', '٢. المقدمة ومشكلة البحث'], ['3. Literature Review', '٣. مراجعة الأدبيات'], ['4. Methodology', '٤. المنهجية'], ['5. Findings & Discussion', '٥. النتائج والمناقشة'], ['6. Conclusion', '٦. الخاتمة']];
const SEC_IDS = ['sec_abstract', 'sec_intro', 'sec_lit', 'sec_method', 'sec_findings', 'sec_conc'];
const REASONS = [['Off topic', 'خارج الموضوع'], ['Wrong population', 'مجتمع دراسة غير مناسب'], ['Wrong study design', 'تصميم غير مناسب'], ['Not primary research', 'ليست دراسة أصلية'], ['Full text unavailable', 'النص الكامل غير متاح']];
const COLS = [['Chapter 1: Intro', 'الفصل الأول: المقدمة'], ['Chapter 2: Core Theory', 'الفصل الثاني: الإطار النظري'], ['Methodology', 'المنهجية'], ['To Read', 'للقراءة لاحقًا']];
const BUILTIN = new Map([...SECTIONS, ...REASONS, ...COLS].flatMap(([e, a]) => [[e, [e, a]], [a, [e, a]]]));
/** Built-in names follow the interface language; anything the user typed is shown as typed. */
export const loc = (s) => { const x = BUILTIN.get(s); return x ? t(...x) : s; };
export const newSections = (ar) => SECTIONS.map((s, i) => ({ id: SEC_IDS[i], title: s[ar ? 1 : 0], content: '', open: i < 3 }));
export const newProject = (title = '', binding = 'bottle', ar = false) => ({
  id: uid('prj'), title, binding, createdAt: Date.now(), papers: {}, session: null, filters: { ...DEFAULT_FILTERS }, history: [], saved: [],
  collections: ar ? ['الفصل ١: المقدمة', 'الفصل ٢: النظرية', 'المنهجية', 'للقراءة'] : ['Chapter 1: Intro', 'Chapter 2: Core Theory', 'Methodology', 'To Read'],
  matrix: [], sections: newSections(ar), targetWords: 15000, snapshots: [], cited: [], claims: [], hiddenClaims: [],
  prisma: { include: [], exclude: [], reasons: ar ? ['خارج الموضوع', 'مجتمع دراسة غير مناسب', 'تصميم غير مناسب', 'ليست دراسة أصلية', 'النص الكامل غير متاح'] : ['Off topic', 'Wrong population', 'Wrong study design', 'Not primary research', 'Full text unavailable'], batches: [] },
  model: { ...EMPTY_MODEL }, gap: null, rqs: [], savedTitles: [], meta: { measure: 'SMD', studies: [] }, claimText: '', chat: [], defense: {}, legacyNotice: 0,
});
export const newState = () => { const p = newProject(); return { version: 2, theme: '', lang: 'en', activeId: p.id, projects: [p], settings: { style: 'apa', weights: { ...DEFAULT_WEIGHTS }, consensus: 'equal', sources: ['openalex', 'crossref', 'epmc', 's2', 'core'] }, updatedAt: Date.now() }; };

export function assignKey(project, p) {
  if (p.key) return p.key; const taken = new Set(Object.values(project.papers).filter((x) => x !== p).map((x) => x.key)); const base = citeKey(p); let k = base, i = 0; while (taken.has(k)) k = base + String.fromCharCode(97 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : ''); p.key = k; return k;
}
const V1_STANCE = { yes: 'support', mixed: 'mixed', no: 'oppose', neutral: 'undecided', support: 'support', oppose: 'oppose', undecided: 'undecided', supports: 'support', supporting: 'support', opposes: 'oppose', opposing: 'oppose', against: 'oppose', for: 'support' };
const v1Stance = (s) => V1_STANCE[String(s || '').trim().toLowerCase()] || '';
const isDemo = (p) => /demo/i.test(String(p.doi || '')) || /^demo_/.test(String(p.id || '')) || (p.sources || []).includes('Sample Dataset');
export function paperFromV1(o) {
  const src = o.sources?.length ? o.sources : [o.source || 'Imported']; const map = { CrossRef: 'Crossref', 'Google Scholar': 'Imported', 'Sample Dataset': 'Sample data', EuropePMC: 'Europe PMC' }; const sample = isDemo(o);
  // v1 stored the raw BibTeX paste as the "abstract" of imported papers.
  const abs = /^\s*@\w+\s*\{/.test(o.abstract || '') ? '' : cleanAbstract(o.abstract);
  const p = makePaper({ ...o, id: String(o.id || uid('p')), doi: sample ? '' : o.doi, url: sample ? '' : o.url, pdf: o.pdf || o.pdfUrl, oa: o.isOpenAccess ?? o.oa ?? null, venue: ['Academic Publication', 'Google Scholar'].includes(o.venue) ? '' : o.venue, abstract: abs, citedAt: src.length === 1 ? map[src[0]] || src[0] : '', sources: [...new Set(src.map((s) => map[s] || s))] });
  p.authors = p.authors.filter((a) => !/^(unknown|imported) author$/i.test(a)); if (src.includes('Google Scholar')) p.citations = null; if (sample) p.sample = true; p.origin = 'legacy'; return p;
}
/** v1 → one v2 project. v1 stances were auto-guessed unless overridden and the two cannot be told apart, so they become suggestions to confirm. */
export function projectFromV1(v1) {
  const pr = newProject(v1.activeThesisTitle && v1.activeThesisTitle !== 'Untitled Thesis Project' ? v1.activeThesisTitle : ''); let guessed = 0;
  (v1.library || []).forEach((o) => { const p = paperFromV1(o); p.lib = true; p.addedAt = Date.now(); p.collections = [...new Set([].concat(o.collections || [], o.collection || []).filter(Boolean))]; p.notes = o.notes || ''; if (v1Stance(o.stance)) { p.legacyStance = v1Stance(o.stance); guessed++; } pr.papers[p.id] = p; assignKey(pr, p); });
  if (v1.collections?.length) pr.collections = [...v1.collections]; Object.values(pr.papers).forEach((p) => p.collections.forEach((c) => { if (!pr.collections.includes(c)) pr.collections.push(c); }));
  const blank = (s) => (PLACEHOLDER.test(s || '') ? '' : s || '');
  pr.matrix = (v1.matrix || []).map((r) => ({ id: r.id || uid('mat'), paperId: r.paperId && pr.papers[r.paperId] ? r.paperId : null, citation: r.citation || '', year: String(r.year || ''), methodology: blank(r.methodology), findings: blank(r.findings), limitations: blank(r.limitations), relevance: blank(r.relevance), stance: '', legacyStance: v1Stance(r.stance), notes: r.notes || '' }));
  if (v1.draftSections?.length) pr.sections = v1.draftSections.map((s) => ({ id: s.id || uid('sec'), title: s.title || '', content: s.content || '', open: !!s.open }));
  pr.cited = (v1.citedIds || []).filter((id) => pr.papers[id]); pr.history = (v1.searchHistory || []).filter((x) => typeof x === 'string'); if (v1.targetWords >= 500) pr.targetWords = v1.targetWords; pr.legacyNotice = guessed; return pr;
}
export function migrateV1(v1) {
  const s = newState(); const pr = projectFromV1(v1); s.projects = [pr]; s.activeId = pr.id; s.theme = v1.theme || ''; if (v1.lang === 'ar' || v1.language === 'ar') s.lang = 'ar'; s.migratedFrom = { version: 1, at: Date.now() };
  // Keep anything a newer v1 build may have stored that this version does not know about.
  const known = new Set(['theme', 'lang', 'language', 'activeThesisTitle', 'library', 'collections', 'matrix', 'draftSections', 'citedIds', 'searchHistory', 'targetWords', 'updatedAt']); const extra = Object.fromEntries(Object.entries(v1).filter(([k]) => !known.has(k))); if (Object.keys(extra).length) s.legacyExtra = extra; return s;
}
/** Fill defaults so older or hand-edited v2 files never crash the app. */
export function normalise(raw) {
  const b = newState(), s = { ...b, ...raw, version: 2 }; s.settings = { ...b.settings, ...(raw.settings || {}) }; s.settings.weights = { ...DEFAULT_WEIGHTS, ...(raw.settings?.weights || {}) };
  s.projects = (raw.projects?.length ? raw.projects : b.projects).map((p) => { const d = newProject(); const q = { ...d, ...p }; q.filters = { ...DEFAULT_FILTERS, ...(p.filters || {}) }; q.prisma = { ...d.prisma, ...(p.prisma || {}) }; q.model = { ...EMPTY_MODEL, ...(p.model || {}) }; q.meta = { ...d.meta, ...(p.meta || {}) }; q.papers = Object.fromEntries(Object.entries(q.papers || {}).map(([k, x]) => [k, { ...makePaper(x), ...x, doi: cleanDoi(x.doi), sources: x.sources || [], authors: x.authors || [], concepts: x.concepts || [], countries: x.countries || [], institutions: x.institutions || [], collections: x.collections || [] }])); return q; });
  if (!s.projects.some((p) => p.id === s.activeId)) s.activeId = s.projects[0].id; return s;
}
export function parseBackup(d) {
  if (d?.version === 2 && Array.isArray(d.projects)) return normalise(d); if (d && (Array.isArray(d.library) || Array.isArray(d.draftSections) || Array.isArray(d.matrix))) return migrateV1(d); throw new Error('Not a ScholarPulse backup');
}
export function load(ls = localStorage) {
  try { const raw = ls.getItem(KEY); if (raw) return { state: normalise(JSON.parse(raw)) }; } catch (e) { try { ls.setItem(`${KEY}_corrupt`, ls.getItem(KEY)); } catch { /* storage full */ } return { state: newState(), error: e.message }; }
  try { const raw = ls.getItem(KEY_V1); if (raw) return { state: migrateV1(JSON.parse(raw)), migrated: true }; } catch (e) { return { state: newState(), error: e.message }; }
  return { state: newState() };
}
/** Drop papers nothing refers to any more, so storage does not grow with every search. */
export function collect(pr) {
  const keep = new Set([...(pr.session?.ids || []), ...pr.cited, ...pr.matrix.map((r) => r.paperId), ...pr.meta.studies.map((s) => s.paperId)]);
  for (const [id, p] of Object.entries(pr.papers)) if (!keep.has(id) && !p.lib && !p.queued && !p.stance && !p.notes && !p.graph && !Object.keys(p.claimStance || {}).length) delete pr.papers[id];
}
export function persist(state, ls = localStorage) {
  try { ls.setItem(KEY, JSON.stringify(state)); return { ok: true }; } catch (e) {
    // Quota: reference lists can be fetched again, user work cannot. Drop the former and retry once.
    const slim = { ...state, projects: state.projects.map((p) => ({ ...p, papers: Object.fromEntries(Object.entries(p.papers).map(([k, x]) => [k, x.lib || x.queued ? { ...x, refs: null } : { ...x, refs: null, abstract: (x.abstract || '').slice(0, 600) }])) })) };
    try { ls.setItem(KEY, JSON.stringify(slim)); return { ok: true, slim: true }; } catch { return { ok: false, error: e.message }; }
  }
}
/* ---------- PRISMA ---------- */
export function prismaCounts(pr) {
  const q = Object.values(pr.papers).filter((p) => p.queued), dec = (d) => q.filter((p) => p.screen?.d === d); const db = pr.prisma.batches.filter((b) => b.kind === 'search'), oth = pr.prisma.batches.filter((b) => b.kind !== 'search'); const sum = (l) => l.reduce((a, b) => a + b.identified, 0); const per = {}; db.forEach((b) => Object.entries(b.per || {}).forEach(([k, v]) => { per[k] = (per[k] || 0) + v; })); const kinds = {}; oth.forEach((b) => { kinds[b.kind] = (kinds[b.kind] || 0) + b.identified; });
  const reasons = {}; dec('exclude').forEach((p) => { const r = p.screen.r || ''; reasons[r] = (reasons[r] || 0) + 1; }); const identified = sum(db) + sum(oth);
  return { identified, databases: sum(db), other: sum(oth), per, kinds, duplicates: identified - q.length, unique: q.length, screened: q.filter((p) => p.screen?.d && p.screen.d !== 'maybe').length, waiting: q.filter((p) => !p.screen?.d).length, maybe: dec('maybe').length, excluded: dec('exclude').length, included: dec('include').length, reasons };
}
