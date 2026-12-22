// Everything here is computed from the list of papers passed in. Callers pass the filtered set, so every figure follows the filters.
import { t, num, pct } from './i18n.js';
import { norm, tokens, stem, stems, conceptsOf, conceptMatches, sentences, clamp, termRegex, splitQuestion } from './text.js';
import { designOf, DESIGN_LABEL, sampleOf, keyFinding, shortCite, titleKey } from './papers.js';

export const THIS_YEAR = new Date().getFullYear();
export const STANCES = ['support', 'mixed', 'oppose', 'undecided'];
export const stanceName = (s) => ({ support: t('Supports', 'يؤيد'), mixed: t('Mixed', 'مختلط'), oppose: t('Opposes', 'يعارض'), undecided: t('Undecided', 'غير محسوم') }[s] || t('Not tagged', 'بلا وسم'));

/* ---------- filters ---------- */
export const DEFAULT_FILTERS = { oa: false, from: '', to: '', type: 'all', design: 'all', stance: 'all', source: 'all', minCites: 0, theme: '', hideWeak: false, sort: 'relevance' };
export function applyFilters(papers, f, rel, grade) {
  const from = parseInt(f.from, 10), to = parseInt(f.to, 10); const th = f.theme ? termRegex(f.theme) : null;
  const list = papers.filter((p) => !(f.oa && p.oa !== true) && !(from && (!p.year || p.year < from)) && !(to && (!p.year || p.year > to)) && !(f.type !== 'all' && p.type !== f.type)
    && !(f.design !== 'all' && designOf(p) !== f.design) && !(f.stance === 'untagged' ? !!p.stance : f.stance !== 'all' && p.stance !== f.stance) && !(f.source !== 'all' && !p.sources.includes(f.source))
    && !(Number(f.minCites) > 0 && (p.citations || 0) < Number(f.minCites)) && !(th && !th.test(norm(`${p.title} ${p.abstract} ${p.concepts.join(' ')}`))) && !(f.hideWeak && rel?.(p)?.band === 'weak'));
  const by = { citations: (a, b) => (b.citations || 0) - (a.citations || 0), recent: (a, b) => (b.year || 0) - (a.year || 0), grade: (a, b) => (grade ? grade(b) - grade(a) : 0), relevance: (a, b) => (rel ? rel(b).sortKey - rel(a).sortKey : 0) };
  return list.sort(by[f.sort] || by.relevance);
}

/* ---------- descriptive statistics ---------- */
export function stats(papers) {
  const n = papers.length, withCites = papers.filter((p) => p.citations != null), oaKnown = papers.filter((p) => p.oa != null), dated = papers.filter((p) => p.year);
  const total = withCites.reduce((s, p) => s + p.citations, 0), sorted = withCites.map((p) => p.citations).sort((a, b) => a - b);
  const vel = papers.filter((p) => p.citations != null && p.year).map((p) => ({ p, v: p.citations / Math.max(1, THIS_YEAR - p.year + 1) })).sort((a, b) => b.v - a.v);
  const tally = (f) => { const m = new Map(); papers.forEach((p) => [].concat(f(p)).filter(Boolean).forEach((k) => m.set(k, (m.get(k) || 0) + 1))); return [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))); };
  const years = {}; dated.forEach((p) => { years[p.year] = (years[p.year] || 0) + 1; });
  return {
    n, totalCitations: total, citesKnown: withCites.length, avgCitations: withCites.length ? total / withCites.length : null,
    medianCitations: sorted.length ? (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2 : null,
    oa: papers.filter((p) => p.oa === true).length, oaKnown: oaKnown.length, withAbstract: papers.filter((p) => p.abstract).length, dated: dated.length, years,
    recent5: dated.filter((p) => p.year >= THIS_YEAR - 5).length, velocity: vel, venues: tally((p) => p.venue), types: tally((p) => p.type), designs: tally(designOf), sources: tally((p) => p.sources),
    countries: tally((p) => p.countries), withCountry: papers.filter((p) => p.countries.length).length, institutions: tally((p) => p.institutions), concepts: tally((p) => p.concepts), authors: tally((p) => p.authors.slice(0, 12)),
  };
}
/** Reporting verbs and vague adjectives say nothing about a topic. */
const FILLER = new Set('found find finds finding findings show shows showed shown suggest suggests suggested indicate indicates indicated reveal revealed report reports reported review reviews reviewed survey surveys surveyed examine examines examined explore explores explored investigate investigated investigates improve improves improved increase increased increases reduce reduced long short high higher highest lower large small significant significantly important various different several many using used based among results result study studies paper article research analysis data method methods approach conclusion conclusions purpose objective background aims provide provides provided however therefore also well including include included compared associated related potential recent current new'.split(' '));
export function themes(papers, question = '', k = 14) {
  const asked = new Set(stems(question)); const bi = new Map(), uni = new Map();
  papers.forEach((p) => {
    const w = norm(`${p.title}. ${p.abstract}`).split(' '); const seen = new Set();
    for (let i = 0; i < w.length; i++) {
      const a = w[i], b = w[i + 1]; const ok = (x) => x && x.length > 3 && !FILLER.has(x) && tokens(x).length;
      if (ok(a) && !seen.has(stem(a))) { seen.add(stem(a)); const e = uni.get(stem(a)) || { w: a, n: 0 }; e.n++; uni.set(stem(a), e); }
      if (ok(a) && ok(b)) { const key = `${a} ${b}`; if (!seen.has(key)) { seen.add(key); bi.set(key, (bi.get(key) || 0) + 1); } }
    }
  });
  const out = [...bi.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, Math.ceil(k * 0.6)).map(([w, n]) => ({ term: w, n }));
  const covered = new Set(out.flatMap((x) => x.term.split(' ').map(stem)));
  [...uni.entries()].filter(([s, e]) => e.n >= 2 && !covered.has(s) && !asked.has(s)).sort((a, b) => b[1].n - a[1].n).slice(0, k - out.length).forEach(([, e]) => out.push({ term: e.w, n: e.n }));
  return out;
}

/* ---------- consensus: only what the user tagged ---------- */
export const WEIGHTS = { equal: ['Equal weight', 'وزن متساوٍ'], design: ['Trials and meta-analyses ×3', 'التجارب والتحليلات البعدية ×3'], cites: ['Citations per year', 'الاستشهادات سنويًا'] };
export function weightOf(p, mode) {
  if (mode === 'design') return { rct: 3, meta: 3, quasi: 2, review: 1.8, longitudinal: 1.8, experiment: 1.8 }[designOf(p)] || 1;
  if (mode === 'cites') return 1 + Math.log10((p.citations || 0) / Math.max(1, THIS_YEAR - (p.year || THIS_YEAR) + 1) + 1);
  return 1;
}
export function consensus(papers, mode = 'equal', stanceFn = (p) => p.stance) {
  const tagged = papers.filter((p) => STANCES.includes(stanceFn(p))); const counts = { support: 0, mixed: 0, oppose: 0, undecided: 0 }, w = { ...counts };
  tagged.forEach((p) => { const s = stanceFn(p); counts[s]++; w[s] += weightOf(p, mode); });
  const tot = Object.values(w).reduce((a, b) => a + b, 0);
  return { n: tagged.length, of: papers.length, counts, share: tot ? Object.fromEntries(STANCES.map((s) => [s, w[s] / tot])) : null, tagged };
}

/* ---------- evidence grading ---------- */
export const DEFAULT_WEIGHTS = { design: 35, sample: 15, venue: 15, citations: 15, oa: 5, recency: 15 };
export const CRITERIA = {
  design: () => [t('Study design', 'تصميم الدراسة'), t('Detected from title and abstract wording. Meta-analysis and randomised trial 1.0; quasi-experiment 0.85; review, experiment, longitudinal 0.8; mixed methods 0.65; survey 0.5; qualitative 0.5; modelling 0.4. Not detected: skipped.', 'يُكتشف من صياغة العنوان والملخص. التحليل البعدي والتجربة العشوائية 1.0، شبه التجريبي 0.85، المراجعة والتجربة والدراسة الطولية 0.8، المناهج المختلطة 0.65، المسح 0.5، النوعي 0.5، النمذجة 0.4. وإن لم يُكتشف التصميم فلا يُحتسب المعيار.')],
  sample: () => [t('Sample size signal', 'مؤشر حجم العينة'), t('First sample size stated in the abstract. 1,000 or more 1.0; 300 or more 0.75; 100 or more 0.5; 30 or more 0.3; below 30 0.15. Not stated: skipped.', 'أول حجم عينة مذكور في الملخص. 1000 فأكثر 1.0، و300 فأكثر 0.75، و100 فأكثر 0.5، و30 فأكثر 0.3، وأقل من 30 يساوي 0.15. وإن لم يُذكر فلا يُحتسب المعيار.')],
  venue: () => [t('Venue', 'جهة النشر'), t('Journal article or review with a named venue 1.0; conference 0.7; book 0.6; preprint or thesis 0.4. This is a proxy for peer review, not proof.', 'مقالة أو مراجعة في مجلة مسماة 1.0، مؤتمر 0.7، كتاب 0.6، نسخة أولية أو رسالة 0.4. هذا مؤشر تقريبي على التحكيم وليس دليلًا عليه.')],
  citations: () => [t('Citations per year', 'الاستشهادات سنويًا'), t('log10(citations per year + 1) ÷ 2, capped at 1. Measures attention, not quality, so keep the weight modest.', 'لوغاريتم (الاستشهادات سنويًا + 1) ÷ 2 بحد أقصى 1. يقيس الاهتمام لا الجودة، فاجعل وزنه معتدلًا.')],
  oa: () => [t('Open access', 'الوصول الحر'), t('Open 1.0; closed 0.3. Reflects how easily the work can be checked.', 'متاح 1.0، مغلق 0.3. يعكس سهولة التحقق من العمل.')],
  recency: () => [t('Recency', 'الحداثة'), t('1.0 for this year, falling to 0 at 20 years old.', '1.0 للعام الحالي وينخفض إلى 0 عند 20 عامًا.')],
};
const JUDGE = { met: 1, partly: 0.5, no: 0 };
export function gradeOf(p, weights = DEFAULT_WEIGHTS) {
  if (!p.abstract) return { ok: false, reason: 'noabstract' };
  const d = designOf(p), s = sampleOf(p), age = p.year ? THIS_YEAR - p.year : null, auto = {
    design: { meta: 1, rct: 1, quasi: 0.85, review: 0.8, experiment: 0.8, longitudinal: 0.8, mixed: 0.65, survey: 0.5, qualitative: 0.5, modelling: 0.4 }[d] ?? null,
    sample: s ? (s.n >= 1000 ? 1 : s.n >= 300 ? 0.75 : s.n >= 100 ? 0.5 : s.n >= 30 ? 0.3 : 0.15) : null,
    venue: { article: p.venue ? 1 : null, review: p.venue ? 1 : null, conference: 0.7, book: 0.6, preprint: 0.4, thesis: 0.4 }[p.type] ?? null,
    citations: p.citations == null || age == null ? null : clamp(Math.log10(p.citations / Math.max(1, age + 1) + 1) / 2, 0, 1),
    oa: p.oa == null ? null : p.oa ? 1 : 0.3, recency: age == null ? null : clamp(1 - age / 20, 0, 1),
  };
  const what = { design: t(...DESIGN_LABEL[d]), sample: s ? `“${s.text}”` : t('not stated in abstract', 'غير مذكور في الملخص'), venue: p.venue || t('not indexed', 'غير مفهرس'), citations: p.citations == null ? t('not indexed', 'غير مفهرس') : t(`${num(p.citations)} total`, `${num(p.citations)} إجمالًا`), oa: p.oa == null ? t('unknown', 'غير معروف') : p.oa ? t('open', 'متاح') : t('closed', 'مغلق'), recency: p.year || t('unknown', 'غير معروف') };
  let sum = 0, w = 0; const all = Object.values(weights).reduce((a, b) => a + Number(b || 0), 0) || 1;
  const rows = Object.keys(auto).map((k) => { const j = p.grade?.[k]; const v = j ? JUDGE[j] : auto[k]; const wt = Number(weights[k]) || 0; if (v != null) { sum += v * wt; w += wt; } return { k, value: v, weight: wt, what: what[k], manual: !!j, judge: j || 'auto' }; });
  return w ? { ok: true, score: Math.round((sum / w) * 100), coverage: w / all, rows, design: d } : { ok: false, reason: 'noweights' };
}
/** GRADE-style summary for a set of tagged papers. A heuristic, with every step shown. */
export function gradeSummary(papers, weights, stanceFn = (p) => p.stance) {
  const g = papers.map((p) => ({ p, g: gradeOf(p, weights), d: designOf(p), s: stanceFn(p) })), rated = g.filter((x) => x.g.ok);
  if (!rated.length) return null;
  const steps = []; const trials = rated.filter((x) => x.d === 'rct' || x.d === 'meta').length;
  let lvl = trials / rated.length >= 0.5 ? 4 : trials ? 3 : 2;
  steps.push(t(`Starts at ${lvl} of 4: ${trials} of ${rated.length} papers show trial or meta-analysis wording.`, `يبدأ من ${lvl} من 4: عدد الأوراق التي تظهر فيها صياغة تجربة عشوائية أو تحليل بعدي هو ${trials} من ${rated.length}.`));
  const mean = rated.reduce((s, x) => s + x.g.score, 0) / rated.length;
  if (mean < 50) { lvl--; steps.push(t(`Down 1 for risk of bias: mean rubric score ${Math.round(mean)} is under 50.`, `ينقص 1 لخطر التحيز: متوسط درجة المعايير ${Math.round(mean)} أقل من 50.`)); }
  const sup = g.filter((x) => x.s === 'support').length, opp = g.filter((x) => x.s === 'oppose').length, mix = g.filter((x) => x.s === 'mixed').length, tag = sup + opp + mix;
  if (tag >= 2 && Math.max(sup, opp, mix) / tag < 0.7) { lvl--; steps.push(t(`Down 1 for inconsistency: tags are ${sup} support, ${mix} mixed, ${opp} oppose.`, `ينقص 1 لعدم الاتساق: الوسوم ${sup} مؤيد و${mix} مختلط و${opp} معارض.`)); }
  if (rated.length < 3) { lvl--; steps.push(t(`Down 1 for imprecision: only ${rated.length} gradable paper(s).`, `ينقص 1 لعدم الدقة: عدد الأوراق القابلة للتقييم ${rated.length} فقط.`)); }
  if (tag && tag < 3) { lvl--; steps.push(t(`Down 1 for imprecision: only ${tag} tagged papers on this claim.`, `ينقص 1 لعدم الدقة: عدد الأوراق الموسومة لهذا الادعاء ${tag} فقط.`)); }
  steps.push(t('Publication bias and indirectness are not assessed here. Judge those yourself.', 'لا يُقيَّم هنا تحيز النشر ولا عدم المباشرة؛ احكم عليهما بنفسك.'));
  lvl = clamp(lvl, 1, 4);
  return { level: lvl, label: [t('Very low', 'منخفضة جدًا'), t('Low', 'منخفضة'), t('Moderate', 'متوسطة'), t('High', 'عالية')][lvl - 1], steps, mean: Math.round(mean), n: rated.length, ungraded: g.length - rated.length };
}

/* ---------- claims ---------- */
export function defaultClaims(question) {
  const c = conceptsOf(question), { focus, outcome } = splitQuestion(question); const f = c.filter((x) => x.role === 'focus' && !x.generic), o = c.filter((x) => x.role === 'outcome' && !x.generic);
  if (!f.length) return [];
  if (!o.length) return f.length > 1 ? f.slice(0, 3).map((x) => ({ id: `auto_${x.label}`, auto: true, text: x.asked, need: [x.label] })) : [{ id: 'auto_main', auto: true, text: focus, need: f.map((x) => x.label) }];
  const order = norm(outcome); o.sort((a, b) => order.indexOf(a.asked) - order.indexOf(b.asked));
  return o.map((x) => ({ id: `auto_${x.label}`, auto: true, text: t(`${focus} affects ${x.asked}`, `أثر ${focus} في ${x.asked}`), need: [...f.map((y) => y.label), x.label] }));
}
export function claimPapers(claim, papers) {
  const cs = conceptsOf(claim.auto ? claim.text.replace(/ affects /, ' improve ').replace(/^أثر (.*) في (.*)$/, '$1 $2') : claim.text).filter((c) => !c.generic);
  if (!cs.length) return [];
  return papers.filter((p) => { const x = norm(`${p.title} ${p.abstract}`); const hit = cs.filter((c) => conceptMatches(c, x)).length; return hit === cs.length || (cs.length >= 3 && hit >= cs.length - 1 && conceptMatches(cs[cs.length - 1], x)); });
}
export const claimStance = (claim) => (p) => p.claimStance?.[claim.id] || p.stance;

/* ---------- gaps, each with its evidence ---------- */
export const COUNTRY = { US: 'United States', GB: 'United Kingdom', CN: 'China', DE: 'Germany', IN: 'India', AU: 'Australia', CA: 'Canada', EG: 'Egypt', SA: 'Saudi Arabia', AE: 'United Arab Emirates', TR: 'Türkiye', NL: 'Netherlands', ES: 'Spain', IT: 'Italy', FR: 'France', JP: 'Japan', KR: 'South Korea', BR: 'Brazil', PK: 'Pakistan', MY: 'Malaysia', ID: 'Indonesia' };
const MENA = new Set(['EG', 'SA', 'AE', 'QA', 'KW', 'BH', 'OM', 'JO', 'LB', 'IQ', 'SY', 'YE', 'PS', 'LY', 'TN', 'DZ', 'MA', 'SD']);
export function countryName(code) { try { return new Intl.DisplayNames([t('en', 'ar')], { type: 'region' }).of(code) || code; } catch { return COUNTRY[code] || code; } }
const SECTORS = [
  ['healthcare', 'الرعاية الصحية', /hospital|health\s?care|clinic|nurs|patient/i], ['education', 'التعليم', /universit(?:y|ies) student|school|higher education|classroom|teacher/i], ['technology', 'التقنية', /software|technology compan|tech(?:nology)? (?:firm|sector|industry)|it (?:firm|sector|compan)/i],
  ['finance', 'المالية', /bank|financial (?:service|sector|institution)|insurance/i], ['manufacturing', 'التصنيع', /manufactur|factory|industrial firm/i], ['public sector', 'القطاع الحكومي', /public sector|government|civil serv|municipal/i], ['small firms', 'الشركات الصغيرة', /\bsmes?\b|small (?:and medium|business|firm)/i], ['hospitality and retail', 'الضيافة والتجزئة', /hotel|hospitality|tourism|retail/i],
];
export function gaps(papers, question = '') {
  const out = []; const abs = papers.filter((p) => p.abstract), N = abs.length, n = papers.length;
  if (n < 3) return out;
  const txt = new Map(abs.map((p) => [p.id, norm(`${p.title} ${p.abstract}`)])); const has = (r) => abs.filter((p) => r.test(`${p.title} ${p.abstract}`));
  const D = (k) => abs.filter((p) => [].concat(k).includes(designOf(p))); const nearest = (list, k = 3) => list.slice(0, k).map((p) => p.id);
  const topic = splitQuestion(question); const F = topic.focus || t('the topic', 'الموضوع'), O = topic.outcome || t('its outcomes', 'نتائجه');
  const push = (g) => out.push(g);
  const weigh = (share) => (share <= 0.05 ? 3 : share <= 0.12 ? 2 : 1);
  if (N >= 5) {
    const lon = D(['longitudinal']); if (lon.length / N < 0.15) push({ id: 'longitudinal', s: weigh(lon.length / N), title: t('Longitudinal evidence is thin', 'الأدلة الطولية قليلة'), type: t('Longitudinal', 'طولي'), evidence: t(`${lon.length} of ${N} papers with an abstract show longitudinal wording (panel, cohort, multi-wave).`, `عدد الأوراق التي تظهر فيها صياغة طولية (لوحية أو أترابية أو متعددة الموجات): ${lon.length} من ${N} ورقة لها ملخص.`), angle: t(`Does the effect of ${F} on ${O} hold, fade or grow over time?`, `هل يثبت أثر ${F} في ${O} مع الوقت أم يضعف أم يزداد؟`), ids: nearest(lon.length ? lon : D(['survey', 'rct', 'experiment', 'quasi'])), method: 'longitudinal' });
    const cau = D(['rct', 'quasi', 'experiment']); if (cau.length / N < 0.2) push({ id: 'causal', s: weigh(cau.length / N), title: t('Few designs support causal claims', 'قليل من التصاميم يدعم الاستنتاج السببي'), type: t('Methodological', 'منهجي'), evidence: t(`${cau.length} of ${N} papers show trial, quasi-experimental or experimental wording.`, `عدد الأوراق التي تظهر فيها صياغة تجريبية أو شبه تجريبية: ${cau.length} من ${N}.`), angle: t(`What is the causal effect of ${F} on ${O}, tested with an experimental or quasi-experimental design?`, `ما الأثر السببي لـ ${F} في ${O} وفق تصميم تجريبي أو شبه تجريبي؟`), ids: nearest(cau.length ? cau : abs), method: 'experiment' });
    const qual = D(['qualitative', 'mixed']); if (qual.length / N < 0.15) push({ id: 'qualitative', s: weigh(qual.length / N), title: t('Qualitative and mixed-methods work is scarce', 'الدراسات النوعية والمختلطة نادرة'), type: t('Methodological', 'منهجي'), evidence: t(`${qual.length} of ${N} papers show qualitative or mixed-methods wording.`, `عدد الأوراق التي تظهر فيها صياغة نوعية أو مختلطة: ${qual.length} من ${N}.`), angle: t(`How do the people involved explain the link between ${F} and ${O}?`, `كيف يفسر المعنيون العلاقة بين ${F} و${O}؟`), ids: nearest(qual.length ? qual : abs), method: 'qualitative' });
    const mod = has(/moderat(?:e|es|ed|ing|or|ion)\b(?! (?:to|level|risk|effect size))/i), med = has(/mediat(?:e|es|ed|ing|or|ion)\b/i);
    if (mod.length / N < 0.15) push({ id: 'moderation', s: weigh(mod.length / N), title: t('Moderators are rarely tested', 'نادرًا ما تُختبر المتغيرات المعدِّلة'), type: t('Moderation', 'التعديل'), evidence: t(`${mod.length} of ${N} abstracts mention moderation and ${med.length} mention mediation.`, `عدد الملخصات التي تذكر التعديل ${mod.length} وتلك التي تذكر الوساطة ${med.length} من أصل ${N}.`), angle: t(`For whom, or under what conditions, does ${F} change ${O}?`, `لمن أو في أي ظروف يغيّر ${F} نتائج ${O}؟`), ids: nearest(mod.length ? mod : abs), method: 'moderation' });
    const sec = SECTORS.map(([e, a, r]) => ({ e, a, list: has(r) })).sort((a, b) => b.list.length - a.list.length), named = new Set(sec.flatMap((s) => s.list.map((p) => p.id))).size, absent = sec.filter((s) => !s.list.length);
    if (sec[0].list.length >= 5 && sec[0].list.length / named >= 0.4 && absent.length >= 2) push({ id: 'sector', s: absent.length >= 5 ? 3 : 2, title: t(`Evidence clusters in ${sec[0].e}`, `تتركز الأدلة في قطاع ${sec[0].a}`), type: t('Sector and context', 'القطاع والسياق'), evidence: t(`${named} of ${N} abstracts name a sector; ${sec[0].list.length} are in ${sec[0].e}. None name: ${absent.slice(0, 4).map((x) => x.e).join(', ')}.`, `عدد الملخصات التي تذكر قطاعًا ${named} من ${N}، منها ${sec[0].list.length} في ${sec[0].a}. ولا يذكر أي منها: ${absent.slice(0, 4).map((x) => x.a).join('، ')}.`), angle: t(`Does the link between ${F} and ${O} hold in ${absent[0].e}?`, `هل تصح العلاقة بين ${F} و${O} في قطاع ${absent[0].a}؟`), ids: nearest(sec[0].list), context: absent[0].e });
    const withN = abs.map((p) => ({ p, s: sampleOf(p) })).filter((x) => x.s), small = withN.filter((x) => x.s.n < 150);
    if (withN.length >= 4 && small.length / withN.length >= 0.5) push({ id: 'sample', s: 2, title: t('Samples are often small', 'العينات صغيرة في الغالب'), type: t('Population', 'مجتمع الدراسة'), evidence: t(`${small.length} of the ${withN.length} abstracts that state a sample size report fewer than 150.`, `من بين ${withN.length} ملخصًا يذكر حجم العينة، يقل العدد عن 150 في ${small.length} منها.`), angle: t(`Do findings on ${F} and ${O} replicate in a larger, better powered sample?`, `هل تتكرر نتائج ${F} و${O} في عينة أكبر وذات قوة إحصائية أعلى؟`), ids: nearest(small.map((x) => x.p)) });
    const cs = conceptsOf(question).filter((c) => !c.generic); let hole = null;
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const side = (c) => (topic.outcome && norm(topic.outcome).includes(norm(c.asked)) ? 1 : 0); if (topic.outcome && side(cs[i]) === side(cs[j])) continue; const A = abs.filter((p) => conceptMatches(cs[i], txt.get(p.id))), B = abs.filter((p) => conceptMatches(cs[j], txt.get(p.id))), both = A.filter((p) => B.includes(p)); if (A.length >= 3 && B.length >= 3) { const r = both.length / Math.min(A.length, B.length); if (r < 0.35 && (!hole || r < hole.r)) hole = { r, a: cs[i], b: cs[j], A, B, both }; } }
    if (hole) push({ id: 'concept', s: hole.both.length <= 1 ? 3 : 2, title: t(`“${hole.a.asked}” and “${hole.b.asked}” are rarely studied together`, `نادرًا ما يُدرس «${hole.a.asked}» و«${hole.b.asked}» معًا`), type: t('Concept hole', 'فجوة مفاهيمية'), evidence: t(`${hole.A.length} papers mention the first, ${hole.B.length} the second, but only ${hole.both.length} mention both.`, `يذكر الأول ${hole.A.length} ورقة والثاني ${hole.B.length}، ولا يجمع بينهما إلا ${hole.both.length}.`), angle: t(`How does ${hole.a.asked} relate to ${hole.b.asked}?`, `ما الصلة بين ${hole.a.asked} و${hole.b.asked}؟`), ids: nearest([...hole.both, ...hole.A.filter((p) => !hole.both.includes(p)).slice(0, 1), ...hole.B.filter((p) => !hole.both.includes(p)).slice(0, 1)]) });
  }
  const dated = papers.filter((p) => p.year), rec = dated.filter((p) => p.year >= THIS_YEAR - 3);
  if (dated.length >= 5 && rec.length / dated.length < 0.35) push({ id: 'recency', s: rec.length / dated.length < 0.15 ? 3 : 2, title: t('Recent years are thin', 'السنوات الأخيرة قليلة التغطية'), type: t('Recency', 'الحداثة'), evidence: t(`${rec.length} of ${dated.length} dated papers were published since ${THIS_YEAR - 3}.`, `عدد الأوراق المنشورة منذ ${THIS_YEAR - 3}: ${rec.length} من ${dated.length} ورقة مؤرخة.`), angle: t(`Do earlier findings on ${F} and ${O} still hold after ${THIS_YEAR - 3}?`, `هل ما زالت النتائج السابقة حول ${F} و${O} صحيحة بعد ${THIS_YEAR - 3}؟`), ids: nearest(rec.length ? rec : [...dated].sort((a, b) => b.year - a.year)) });
  const geo = papers.filter((p) => p.countries.length); if (geo.length >= 5) {
    const st = stats(geo).countries, [top, c] = st[0], mena = geo.filter((p) => p.countries.some((x) => MENA.has(x)));
    if (c / geo.length >= 0.35 || mena.length / geo.length < 0.05) push({ id: 'geography', s: c / geo.length >= 0.5 ? 3 : 2, title: c / geo.length >= 0.35 ? t(`Author affiliations concentrate in ${countryName(top)}`, `انتماءات المؤلفين تتركز في ${countryName(top)}`) : t('Almost no authors from Arab countries', 'يكاد يغيب المؤلفون من الدول العربية'), type: t('Geography', 'الجغرافيا'), evidence: t(`${c} of ${geo.length} papers with affiliation data include ${countryName(top)}; ${mena.length} include an Arab country. Affiliation is not always the study site.`, `${c} من ${geo.length} ورقة لها بيانات انتماء تشمل ${countryName(top)}، و${mena.length} تشمل دولة عربية. الانتماء لا يعني دائمًا مكان إجراء الدراسة.`), angle: t(`Do findings on ${F} and ${O} transfer to ${mena.length ? 'under-represented countries' : 'Arab countries'}?`, `هل تنتقل نتائج ${F} و${O} إلى ${mena.length ? 'الدول الأقل تمثيلًا' : 'الدول العربية'}؟`), ids: nearest(mena.length ? mena : geo.filter((p) => p.countries.includes(top))), context: mena.length ? '' : 'Arab countries' });
  }
  const known = papers.filter((p) => p.oa != null), open = known.filter((p) => p.oa); if (known.length >= 5 && open.length / known.length < 0.4) push({ id: 'oa', s: 1, title: t('Much of the evidence is behind a paywall', 'جزء كبير من الأدلة خلف اشتراك مدفوع'), type: t('Access', 'الإتاحة'), evidence: t(`${open.length} of ${known.length} papers with a known status are open access.`, `عدد الأوراق المتاحة ${open.length} من ${known.length} ورقة معروفة الحالة.`), angle: t(`An openly documented replication on ${F} with shared data and instruments.`, `إعادة دراسة ${F} بتوثيق مفتوح مع إتاحة البيانات والأدوات.`), ids: nearest(open.length ? open : known) });
  const sup = papers.filter((p) => p.stance === 'support'), opp = papers.filter((p) => p.stance === 'oppose');
  if (sup.length && opp.length) push({ id: 'contradiction', s: 3, title: t('Your tagged papers disagree', 'الأوراق التي وسمتها متعارضة'), type: t('Contradiction', 'تعارض'), evidence: t(`You tagged ${sup.length} as supporting and ${opp.length} as opposing.`, `وسمت ${sup.length} بأنها مؤيدة و${opp.length} بأنها معارضة.`), angle: t(`What explains the conflicting findings on ${F} and ${O}?`, `ما الذي يفسر تعارض النتائج حول ${F} و${O}؟`), ids: [sup[0].id, opp[0].id] });
  return out.sort((a, b) => b.s - a.s);
}

/* ---------- contradictions between tagged papers ---------- */
export function contradictions(papers, claims = []) {
  const out = []; const tried = new Set();
  const consider = (a, b, claim, sa, sb) => {
    const key = [a.id, b.id].sort().join('|'); if (tried.has(key)) return; tried.add(key);
    const A = new Set(stems(`${a.title} ${a.abstract}`)), B = new Set(stems(`${b.title} ${b.abstract}`)); const shared = [...A].filter((x) => B.has(x)); const sim = shared.length / Math.sqrt((A.size || 1) * (B.size || 1));
    if (sim < 0.08 && !claim) return;
    const why = [], da = designOf(a), db = designOf(b), na = sampleOf(a), nb = sampleOf(b);
    if (da !== db && ![da, db].some((x) => ['none', 'unclear'].includes(x))) why.push(t(`Different designs: ${DESIGN_LABEL[da][0]} against ${DESIGN_LABEL[db][0]}.`, `تصميمان مختلفان: ${DESIGN_LABEL[da][1]} مقابل ${DESIGN_LABEL[db][1]}.`));
    if (na && nb && Math.max(na.n, nb.n) / Math.min(na.n, nb.n) >= 3) why.push(t(`Very different sample sizes: ${num(na.n)} against ${num(nb.n)}.`, `حجما عينة متباعدان: ${num(na.n)} مقابل ${num(nb.n)}.`));
    if (a.year && b.year && Math.abs(a.year - b.year) >= 4) why.push(t(`Published ${Math.abs(a.year - b.year)} years apart (${a.year} and ${b.year}).`, `الفارق بين سنتي النشر ${Math.abs(a.year - b.year)} (${a.year} و${b.year}).`));
    if (a.countries.length && b.countries.length && !a.countries.some((c) => b.countries.includes(c))) why.push(t(`No shared country of affiliation: ${a.countries.slice(0, 2).map(countryName).join(', ')} against ${b.countries.slice(0, 2).map(countryName).join(', ')}.`, `لا توجد دولة انتماء مشتركة: ${a.countries.slice(0, 2).map(countryName).join('، ')} مقابل ${b.countries.slice(0, 2).map(countryName).join('، ')}.`));
    const sect = (p) => SECTORS.filter(([, , r]) => r.test(`${p.title} ${p.abstract}`)); const xa = sect(a), xb = sect(b); if (xa.length && xb.length && !xa.some((x) => xb.includes(x))) why.push(t(`Different settings: ${xa[0][0]} against ${xb[0][0]}.`, `سياقان مختلفان: ${xa[0][1]} مقابل ${xb[0][1]}.`));
    if (!a.abstract || !b.abstract) why.push(t('At least one abstract is not indexed, so this comparison uses metadata only.', 'أحد الملخصين على الأقل غير مفهرس، فالمقارنة هنا من البيانات الوصفية فقط.'));
    if (!why.length) why.push(t('No difference shows up in the abstracts or metadata. Read the methods sections to explain this one.', 'لا يظهر فرق في الملخصين أو البيانات الوصفية. اقرأ قسمي المنهجية لتفسير هذا التعارض.'));
    out.push({ a, b, sa, sb, claim, sim, shared: shared.slice(0, 5), why, qa: keyFinding(a), qb: keyFinding(b) });
  };
  for (const c of claims) { const ps = claimPapers(c, papers), f = claimStance(c); ps.filter((p) => f(p) === 'support').forEach((a) => ps.filter((p) => f(p) === 'oppose').forEach((b) => a !== b && consider(a, b, c, 'support', 'oppose'))); }
  papers.filter((p) => p.stance === 'support').forEach((a) => papers.filter((p) => p.stance === 'oppose').forEach((b) => consider(a, b, null, 'support', 'oppose')));
  return out.sort((x, y) => y.sim - x.sim);
}

/* ---------- claim checker (lexical matching) ---------- */
const NEG = /\b(no|not|never|without|fail\w*|lack\w*|neither|nor)\b/i, UP = /\b(increas|improv|rais|boost|enhanc|higher|gain|benefi|positive)/i, DOWN = /\b(decreas|reduc|lower|declin|harm|worse|negative|fewer|less)/i;
export function checkClaims(text, papers) {
  const docs = papers.map((p) => ({ p, title: new Set(stems(p.title)), ss: [p.title, ...sentences(p.abstract)].map((s) => ({ s, w: new Set(stems(s)) })), all: new Set(stems(`${p.title} ${p.abstract}`)) }));
  const df = new Map(); docs.forEach((d) => d.all.forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
  const idf = (w) => Math.log(1 + (docs.length + 1) / ((df.get(w) || 0) + 0.5));
  const texts = docs.map((d) => norm(`${d.p.title} ${d.p.abstract}`));
  return sentences(text).map((s) => {
    const words = [...new Set(stems(s))]; const plain = s.replace(/\[@[^\]]+\]/g, '');
    if (words.length < 3 || /[?؟]\s*$/.test(s)) return { s, level: 'skip', matches: [] };
    const cs = conceptsOf(plain).filter((c) => !c.generic), tot = words.reduce((a, w) => a + idf(w), 0) || 1;
    const matches = docs.map((d, i) => {
      const cov = words.filter((w) => d.all.has(w)).reduce((a, w) => a + idf(w), 0) / tot; const con = cs.length ? cs.filter((c) => conceptMatches(c, texts[i])).length / cs.length : 0;
      let best = { v: 0, s: '' }; d.ss.forEach((x) => { const v = words.filter((w) => x.w.has(w)).reduce((a, w) => a + idf(w), 0) / tot + (cs.length ? 0.5 * cs.filter((c) => conceptMatches(c, norm(x.s))).length / cs.length : 0); if (v > best.v) best = { v, s: x.s }; });
      return { p: d.p, score: clamp(0.3 * cov + 0.35 * con + 0.35 * Math.min(1, best.v), 0, 1), quote: best.s };
    }).sort((a, b) => b.score - a.score).slice(0, 3).filter((m) => m.score >= 0.15);
    const top = matches[0]; let level = !top || top.score < 0.38 ? 'none' : top.score >= 0.6 && top.p.abstract ? 'strong' : 'weak'; let clash = false;
    if (top && level !== 'none') { const dir = (x) => { const v = UP.test(x) && !DOWN.test(x) ? 1 : DOWN.test(x) && !UP.test(x) ? -1 : 0; return NEG.test(x) ? -v : v; }; const a = dir(plain), b = dir(top.quote); if (a && b && a !== b) { clash = true; if (level === 'strong') level = 'weak'; } }
    return { s, level, clash, matches };
  });
}
export { titleKey, shortCite, pct };
