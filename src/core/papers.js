// Paper model: normalising, merging, detected signals. Pure functions.
import { norm, stripTags, sentences, uid } from './text.js';

export const PLACEHOLDER = /^\s*(\[?\s*(no abstract|abstract (missing|not available|unavailable))|click to edit|key finding\.\.\.|gap\.\.\.|relevance\.\.\.|edit\.\.\.)/i;
export const cleanAbstract = (a) => {
  const s = stripTags(a).replace(/^\s*(abstract|summary|background)\s*[:.\-–]?\s+(?=[A-Z])/i, '').trim();
  return !s || PLACEHOLDER.test(s) || s.length < 40 ? '' : s;
};
export const cleanDoi = (d) => {
  const m = String(d || '').trim().match(/10\.\d{4,9}\/[^\s"<>]+/i);
  return m ? m[0].replace(/[.,;)\]}]+$/, '').toLowerCase() : '';
};
export const titleKey = (s) => norm(stripTags(s)).replace(/ /g, '');
export const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');
export const paperKey = (p) => (p.doi ? `doi:${p.doi}` : `t:${titleKey(p.title)}`);
export const link = (p) => (p.sample ? '' : p.doi ? `https://doi.org/${p.doi}` : safeUrl(p.url));

export function normType(raw) {
  const s = String(raw || '').toLowerCase();
  if (/review|meta/.test(s)) return 'review';
  if (/conference|proceeding/.test(s)) return 'conference';
  if (/preprint|posted|working|report/.test(s)) return 'preprint';
  if (/thesis|dissertation/.test(s)) return 'thesis';
  if (/book|chapter|monograph/.test(s)) return 'book';
  if (!s || /article|journal|research/.test(s)) return 'article';
  return 'other';
}
export const TYPES = {
  article: ['Journal article', 'مقالة مجلة'], review: ['Review', 'مراجعة'], conference: ['Conference paper', 'ورقة مؤتمر'], preprint: ['Preprint or report', 'نسخة أولية أو تقرير'], thesis: ['Thesis', 'رسالة علمية'], book: ['Book or chapter', 'كتاب أو فصل'], other: ['Other', 'أخرى'],
};

export function makePaper(o) {
  const doi = cleanDoi(o.doi);
  return {
    id: o.id || (doi ? `doi:${doi}` : uid('p')), title: stripTags(o.title) || 'Untitled', authors: (o.authors || []).map((a) => stripTags(a)).filter(Boolean),
    year: Number(o.year) || 0, venue: stripTags(o.venue), type: o.type || 'article', citations: o.citations == null ? null : Number(o.citations) || 0,
    citedAt: o.citedAt || '', doi, url: safeUrl(o.url), pdf: safeUrl(o.pdf), oa: o.oa == null ? null : !!o.oa, abstract: cleanAbstract(o.abstract),
    sources: o.sources || [], volume: o.volume || '', issue: o.issue || '', pages: o.pages || '', publisher: stripTags(o.publisher),
    oaId: o.oaId || '', epmc: o.epmc || '', refs: o.refs || null, concepts: o.concepts || [], countries: o.countries || [], institutions: o.institutions || [],
    retracted: !!o.retracted,
  };
}

const longer = (a, b) => ((b || '').length > (a || '').length ? b : a);
/** Merge metadata of b into a. User fields on a are never touched. */
export function mergeInto(a, b) {
  for (const s of b.sources) if (!a.sources.includes(s)) a.sources.push(s);
  a.abstract = longer(a.abstract, b.abstract);
  if (b.citations != null && (a.citations == null || b.citations > a.citations)) { a.citations = b.citations; a.citedAt = b.citedAt; }
  if (b.oa === true || a.oa == null) a.oa = b.oa === true ? true : (a.oa ?? b.oa);
  for (const k of ['doi', 'url', 'pdf', 'venue', 'volume', 'issue', 'pages', 'publisher', 'oaId', 'epmc', 'year', 'refs']) if (!a[k] && b[k]) a[k] = b[k];
  if (!a.authors.length || (a.authors.length <= b.authors.length && !a.authors[0].includes(',') && (b.authors[0] || '').includes(','))) a.authors = b.authors.length ? b.authors : a.authors;
  for (const k of ['concepts', 'countries', 'institutions']) if ((b[k] || []).length > (a[k] || []).length) a[k] = b[k];
  if (a.type === 'article' && b.type === 'review') a.type = 'review';
  a.retracted = a.retracted || b.retracted;
  return a;
}
const sameTitle = (a, b) => titleKey(a.title).length >= 15 && titleKey(a.title) === titleKey(b.title) && (!a.year || !b.year || Math.abs(a.year - b.year) <= 2);

export class Index {
  constructor(list = []) { this.doi = new Map(); this.title = new Map(); this.id = new Map(); list.forEach((p) => this.add(p)); }
  add(p) { this.id.set(p.id, p); if (p.doi) this.doi.set(p.doi, p); if (p.altDoi) this.doi.set(p.altDoi, p); const k = titleKey(p.title); if (k.length >= 15 && !this.title.has(k)) this.title.set(k, p); }
  find(p) {
    if (p.doi && this.doi.has(p.doi)) return this.doi.get(p.doi);
    const h = this.title.get(titleKey(p.title));
    if (h && sameTitle(h, p)) return h;
    return this.id.get(p.id) || null;
  }
}
/** DOI first, then normalised title (years within 2, so preprint and published versions merge). */
export function dedupe(list) {
  const idx = new Index(); const out = [];
  for (const p of list) {
    const hit = idx.find(p);
    if (hit) { if (p.doi && hit.doi && p.doi !== hit.doi) hit.altDoi = p.doi; mergeInto(hit, p); idx.add(hit); } else { const c = { ...p, sources: [...p.sources], authors: [...p.authors] }; out.push(c); idx.add(c); }
  }
  return out;
}

/* ------------ signals detected from title/abstract (always labelled "detected") ------------ */
const DESIGNS = [
  ['meta', /meta[\s-]?analy/i], ['review', /systematic review|scoping review|literature review|narrative review|bibliometric/i],
  ['rct', /randomi[sz]ed (?:control|clinical|field|experiment|trial)|\brcts?\b|randomly (?:assign|allocat)|randomi[sz]ed/i],
  ['quasi', /quasi[\s-]?experiment|difference[\s-]in[\s-]difference|regression discontinuity|instrumental variable|natural experiment|staggered/i],
  ['experiment', /\b(?:field|lab(?:oratory)?|online|controlled|between[\s-]subjects?) experiment|experimental (?:study|design|group)|control group/i],
  ['longitudinal', /longitudinal|panel (?:data|study)|cohort|multi[\s-]?wave|time[\s-]lagged|follow[\s-]?up (?:study|survey)/i],
  ['mixed', /mixed[\s-]methods?/i],
  ['qualitative', /qualitative|interviews?\b|focus groups?|ethnograph|grounded theory|thematic analysis|case stud(?:y|ies)/i],
  ['survey', /cross[\s-]sectional|survey|questionnaire|respondents|structural equation|pls[\s-]sem/i],
  ['modelling', /simulation|algorithm|neural network|deep learning|we propose a (?:model|framework)|benchmark/i],
];
export const DESIGN_LABEL = {
  meta: ['Meta-analysis', 'تحليل بعدي'], review: ['Review', 'مراجعة أدبيات'], rct: ['Randomised trial', 'تجربة عشوائية'], quasi: ['Quasi-experiment', 'شبه تجريبي'], experiment: ['Experiment', 'تجربة'], longitudinal: ['Longitudinal', 'دراسة طولية'], mixed: ['Mixed methods', 'مناهج مختلطة'], qualitative: ['Qualitative', 'نوعي'], survey: ['Survey', 'مسح / استبيان'], modelling: ['Modelling', 'نمذجة'], unclear: ['Design not detected', 'التصميم غير محدد'], none: ['No abstract indexed', 'لا يوجد ملخص مفهرس'],
};
export function designOf(p) {
  const title = p.title || '';
  for (const [k, r] of DESIGNS) if (r.test(title)) return k;
  if (p.type === 'review') return 'review';
  if (!p.abstract) return 'none';
  for (const [k, r] of DESIGNS) if (r.test(p.abstract)) return k;
  return 'unclear';
}
const toN = (s) => parseInt(String(s).replace(/[,\s]/g, ''), 10);
export function sampleOf(p) {
  const a = p.abstract || ''; if (!a) return null;
  const NUM = '(\\d{1,3}(?:,\\d{3})+|\\d{2,7})';
  const m = a.match(new RegExp(`\\b[nN]\\s*=\\s*${NUM}`)) || a.match(new RegExp(`${NUM}\\s+(?:[\\p{L}-]+\\s+){0,3}?(?:participants|employees|workers|students|respondents|patients|adults|children|teachers|managers|firms|companies|individuals|subjects|learners|consumers|customers|users|agents|households|people|studies|articles)\\b`, 'iu'));
  if (!m) return null;
  const n = toN(m[1]);
  if (!n || (n >= 1900 && n <= 2099 && !m[1].includes(',') && !/^[nN]\s*=/.test(m[0]))) return null;
  return { n, text: m[0] };
}
const CUES = {
  support: /\b(increas\w+|improv\w+|positive(?:ly)?|benefi\w+|enhanc\w+|gains?|boost\w*|effective|higher|outperform\w*)\b/gi,
  oppose: /\b(no (?:significant |statistically significant )?(?:effect|difference|improvement|evidence)|decreas\w+|declin\w+|negative(?:ly)?|harm\w*|worse\w*|adverse|ineffective|lower(?:s|ed)? (?:performance|productivity|achievement|outcomes?))\b/gi,
  mixed: /\b(mixed (?:results|evidence|findings|effects)|inconclusive|depends? on|heterogen\w+|only (?:when|if|for)|conditional on|whereas|moderated by)\b/gi,
};
/** A wording cue, not a judgement. Never counted in consensus. Null without an abstract. */
export function cueOf(p) {
  if (!p.abstract) return null;
  const c = (r) => new Set((p.abstract.match(r) || []).map((x) => x.toLowerCase())).size;
  const s = c(CUES.support), o = c(CUES.oppose), m = c(CUES.mixed);
  if (m >= 2 || (s >= 2 && o >= 2) || (m && s && o)) return 'mixed';
  if (s > o && s >= 1) return 'support';
  if (o > s && o >= 1) return 'oppose';
  return 'undecided';
}
/** The sentence in the abstract most likely to state the result. Verbatim, or '' when there is no abstract. */
export function keyFinding(p, max = 260) {
  const ss = sentences(p.abstract); if (!ss.length) return '';
  const score = (s, i) => (/\b(results?|findings?|we (?:find|found|show|demonstrate)|show(?:s|ed)?|suggest|indicate|reveal|conclu)/i.test(s) ? 3 : 0) + (/significant|increase|decrease|improve|reduc|effect|associated/i.test(s) ? 2 : 0) + (/\d/.test(s) ? 0.5 : 0) + i / ss.length - (/^(this (?:paper|study|article)|we (?:examine|investigate|study|aim)|the (?:aim|purpose|objective))/i.test(s) ? 2 : 0);
  const best = ss.map((s, i) => [score(s, i), s]).sort((a, b) => b[0] - a[0])[0][1];
  return best.length > max ? `${best.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : best;
}

/* ---------------- names ---------------- */
const PARTICLE = /^(van|von|de|der|den|del|della|di|da|dos|du|la|le|el|al|bin|ibn|ben|ter|ten|abu|abd)$/i;
export function parseName(raw) {
  const s = String(raw || '').trim();
  if (!s) return { family: 'Unknown', given: '' };
  if (s.includes(',')) { const [f, ...g] = s.split(','); return { family: f.trim(), given: g.join(',').trim() }; }
  const w = s.split(/\s+/);
  if (w.length === 1) return { family: w[0], given: '' };
  if (w.length <= 3 && /^[A-Z]{1,3}$/.test(w[w.length - 1]) && !/^[A-Z]{2,}$/.test(w[0])) return { family: w.slice(0, -1).join(' '), given: w[w.length - 1].split('').join('. ') + '.' }; // "Bloom N"
  let i = w.length - 1;
  while (i > 1 && PARTICLE.test(w[i - 1])) i--;
  return { family: w.slice(i).join(' '), given: w.slice(0, i).join(' ') };
}
export const family = (p, i = 0) => (p.authors?.[i] ? parseName(p.authors[i]).family : '');
export const shortCite = (p) => { const n = p.authors?.length || 0; const who = !n ? `“${String(p.title).split(/\s+/).slice(0, 4).join(' ')}”` : n === 1 ? family(p) : n === 2 ? `${family(p)} & ${family(p, 1)}` : `${family(p)} et al.`; return `${who} (${p.year || 'n.d.'})`; };
