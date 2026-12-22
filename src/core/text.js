// Text utilities: normalising, stemming, concept detection. No DOM, no network.
export const esc = (s) => (s == null ? '' : String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));
export const stripTags = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export const norm = (s) => String(s || '').toLowerCase().normalize('NFKC').replace(/[\u064B-\u0652]/g, '').replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const countWords = (s) => { const x = String(s || '').trim(); return x ? x.split(/\s+/).length : 0; };
export const uid = (p = 'x') => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const STOP = new Set(`a an the and or but nor of in on at to for from by with without within into onto over under about between among across through during before after above below than then so as is are was were be been being am do does did done doing has have had having can could may might must shall should will would this that these those it its their they them he she his her we our us you your i me my who whom whose which what when where why how whether if while because not no any all each every some such only own same more most less least much many few very also too just there here both either neither per via vs versus et al however therefore thus using used use based toward towards
study studies paper papers research researcher researchers article results result finding findings evidence effect effects affect affects impact impacts influence influences relationship relationships role increase increases decrease decreases improve improves improving reduce reduces cause causes enhance enhances extent examine examines examining investigate investigates explore explores
في من على إلى الى عن مع هل ما ماذا كيف هو هي هذا هذه ذلك تلك التي الذي أو او و ثم قد كان كانت بين أن ان إن لا لم لن كل بعض دراسة تأثير اثر أثر دور علاقة العلاقة يؤدي تؤدي يزيد تزيد يحسن تحسن`.split(/\s+/));
export const isStop = (w) => STOP.has(w);

export function stem(w) {
  if (/[\u0600-\u06FF]/.test(w)) return w.replace(/^(وال|بال|كال|فال|ال|لل)/, '').replace(/(ات|ون|ين|ية|ها|ة)$/, '');
  if (w.length <= 3) return w;
  let s = w.replace(/ies$/, 'y').replace(/(sses)$/, 'ss').replace(/([^s])s$/, '$1');
  const rules = [[/ational$/, 'at'], [/ization$|isation$/, 'iz'], [/ations?$/, 'at'], [/iveness$/, 'iv'], [/fulness$/, 'ful'], [/ments?$/, ''], [/ness$/, ''], [/ingly$/, ''], [/edly$/, ''], [/ing$/, ''], [/ed$/, ''], [/ors?$/, ''], [/ers?$/, ''], [/ly$/, ''], [/ive$/, 'iv'], [/ity$/, ''], [/al$/, ''], [/e$/, '']];
  for (const [r, to] of rules) { const n = s.replace(r, to); if (n !== s && n.length >= 4) { s = n; break; } }
  return s;
}
export const tokens = (s) => norm(s).split(' ').filter((w) => w && (w.length > 2 || /^(ai|ml|vr|ar|hr|it|b2b)$/.test(w)) && !isStop(w) && !/^\d+$/.test(w));
export const stems = (s) => tokens(s).map(stem);

export function sentences(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const guard = clean.replace(/\b(et al|e\.g|i\.e|vs|cf|Dr|Prof|Fig|No|St|approx|p|n)\.\s/gi, (m) => m.replace('.', '\u0001'));
  return (guard.match(/[^.!?؟]+(?:[.!?؟]+(?=\s|$)|\.(?=\S)[^.!?؟]*)*[.!?؟]*/g) || [guard]).map((s) => s.replace(/\u0001/g, '.').trim()).filter(Boolean);
}

/* ---------------- concept lexicon ----------------
   Synonym groups are shown to the user ("also matched as…") so relevance stays explainable.
   generic:true concepts carry little weight because they appear in almost any abstract. */
const G = (label, terms, o = {}) => ({ label, terms: terms.split('|'), ...o });
export const LEXICON = [
  G('remote work', 'remote work|remote and hybrid|remote or hybrid|remote hybrid|remote working|working remotely|work from home|working from home|works from home|home working|homeworking|telework|telecommut|home based work|distributed work|wfh|work from anywhere|العمل عن بعد|العمل من المنزل'),
  G('hybrid', 'hybrid|flexible work|days a week from home|هجين'),
  G('productivity', 'productivity|productive|job performance|work performance|employee performance|performance|output per|efficiency|إنتاجية|الإنتاجية|أداء'),
  G('retention', 'retention|retain|turnover|attrition|quit|intention to leave|intent to stay|intention to stay|الاحتفاظ|دوران'),
  G('job satisfaction', 'job satisfaction|satisfaction at work|work satisfaction|employee satisfaction|الرضا الوظيفي'),
  G('wellbeing', 'well being|wellbeing|burnout|mental health|stress|work life balance|الرفاهية|الاحتراق'),
  G('AI', 'artificial intelligence|ai|generative ai|genai|chatgpt|gpt|large language model|llm|chatbot|machine learning|intelligent tutor|الذكاء الاصطناعي'),
  G('tutoring', 'tutor|tutoring|intelligent tutoring|teaching assistant|personalized learning|personalised learning|adaptive learning|دروس|تعليم خصوصي'),
  G('students', 'student|learner|pupil|undergraduate|classroom|الطلاب|طلاب', { generic: true }),
  G('learning outcomes', 'learning outcome|learning gain|academic achievement|academic performance|student achievement|test score|exam score|learning performance|student performance|learning effectiveness|مخرجات التعلم|التحصيل'),
  G('automation', 'automation|automated|robot|algorithmic|الأتمتة'),
  G('employment', 'employment|labor market|labour market|jobs|unemployment|wage|job displacement|التوظيف|سوق العمل'),
  G('human capital', 'human capital|skill|reskilling|upskilling|training|رأس المال البشري'),
  G('social media', 'social media|social network|facebook|instagram|linkedin|twitter|tiktok|وسائل التواصل|التواصل الاجتماعي'),
  G('marketing', 'marketing|advertis|promotion campaign|التسويق'),
  G('B2B', 'b2b|business to business|industrial market|industrial marketing'),
  G('lead generation', 'lead generation|lead conversion|sales lead|customer acquisition|lead qualification|توليد العملاء'),
  G('brand', 'brand|branding|العلامة التجارية'),
  G('purchase intention', 'purchase intention|buying intention|purchase behavior|purchase behaviour|willingness to buy|نية الشراء'),
  G('customer satisfaction', 'customer satisfaction|customer loyalty|customer experience|رضا العملاء'),
  G('leadership', 'leadership|leader|manager|القيادة'),
  G('innovation', 'innovation|innovativ|creativity|الابتكار'),
  G('translation', 'translation|translator|interpreting|localization|localisation|الترجمة|التعريب'),
  G('machine translation', 'machine translation|neural machine translation|post editing|الترجمة الآلية'),
  G('trust', 'trust|trustworth|الثقة'),
  G('e-learning', 'e learning|online learning|online course|distance education|blended learning|mooc|التعلم الإلكتروني'),
  G('financial performance', 'financial performance|firm performance|profitability|return on assets|الأداء المالي'),
  G('sustainability', 'sustainab|esg|corporate social responsibility|csr|الاستدامة'),
  G('small firms', 'sme|small and medium|small business|الشركات الصغيرة'),
  G('employees', 'employee|worker|staff|workforce|personnel|الموظفين|العاملين', { generic: true }),
  G('patients', 'patient|المرضى', { generic: true }),
  G('children', 'children|adolescent|youth|الأطفال', { generic: true }),
];
const GENERIC = new Set(['outcome', 'performance', 'learning', 'work', 'model', 'system', 'level', 'factor', 'quality', 'development', 'management', 'process', 'practice', 'strategy', 'business', 'organization', 'company', 'firm', 'people', 'time', 'data', 'technology', 'digital', 'new', 'long', 'term', 'higher', 'success', 'behavior', 'behaviour', 'experience', 'environment'].map(stem));

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LEX_TERMS = new Set(LEXICON.flatMap((g) => g.terms));
export function termRegex(term) {
  const known = LEX_TERMS.has(term); // lexicon terms are already truncated on purpose; free words get stemmed
  const parts = norm(term).split(' ').filter(Boolean);
  const last = parts.length - 1;
  const body = parts.map((p, i) => {
    if (/[\u0600-\u06FF]/.test(p)) return `(?:و|ب|ل|ك|ف)?(?:ال)?${reEsc(p.replace(/^ال/, ''))}`;
    if (p.length <= 3) return reEsc(p) + (i === last && p.length === 3 ? 's?' : '');
    return `${reEsc(i === last && !known ? stem(p) : p)}\\p{L}*`;
  }).join(' ');
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'u');
}
const compiled = new Map();
export function conceptMatches(concept, normalisedText) {
  return concept.terms.some((term) => {
    if (!compiled.has(term)) compiled.set(term, termRegex(term));
    return compiled.get(term).test(normalisedText);
  });
}

const VERB = /\b(increase|improve|affect|reduce|influence|impact|enhance|boost|decrease|predict|drive|moderate|mediate|lead to|leads to|cause|shape|support|promote|raise|lower|contribute to|determine|change|help|strengthen|weaken|foster|hinder)(?:s|es|d|ed)?\b/i;
const AR_VERB = /(?:^|\s)(يزيد|تزيد|يحسن|تحسن|يؤثر على|تؤثر على|يؤدي إلى|تؤدي إلى|يعزز|تعزز|يقلل|تقلل)\s/;
const tidy = (s) => String(s || '').replace(/[?؟."“”]+/g, ' ').replace(/^\s*(and|the|a|an|on|of|to|in|for)\s+/i, '').replace(/\s+(can|could|will|may|might|does|do|significantly|positively|negatively)\s*$/i, '').replace(/\s+/g, ' ').trim();
/** Split "Does X improve Y (in Z)?" into focus / outcome text. */
export function splitQuestion(q) {
  const s = String(q || '').replace(/^\s*(does|do|did|is|are|can|could|will|would|how|to what extent|what is|what are|why|when|whether|هل|كيف|ما)\s+/i, '').replace(/^\s*(does|do|did|is|are|can|the)\s+/i, '').trim();
  let m = s.match(/^(?:the\s+)?(?:effects?|impacts?|influence|roles?)\s+of\s+(.+?)\s+(?:on|in|upon|for)\s+(.+)$/i);
  if (m) return { focus: tidy(m[1]), outcome: tidy(m[2]) };
  m = s.match(/^(?:تأثير|أثر|دور)\s+(.+?)\s+(?:على|في)\s+(.+)$/);
  if (m) return { focus: tidy(m[1]), outcome: tidy(m[2]) };
  m = s.match(/^(?:the\s+)?relationship\s+between\s+(.+?)\s+and\s+(.+)$/i);
  if (m) return { focus: tidy(m[1]), outcome: tidy(m[2]) };
  m = VERB.exec(s) || AR_VERB.exec(s);
  if (m && m.index > 1) return { focus: tidy(s.slice(0, m.index)), outcome: tidy(s.slice(m.index + m[0].length)) };
  return { focus: tidy(s), outcome: '' };
}

/** Turn a research question into weighted concepts with visible synonyms. */
export function conceptsOf(question) {
  const { focus, outcome } = splitQuestion(question);
  const out = [];
  const take = (text, role) => {
    let n = ` ${norm(text)} `;
    // longest lexicon phrases first so "machine translation" wins over "translation"
    const hits = [];
    LEXICON.forEach((g) => g.terms.forEach((term) => { const m = n.match(termRegex(term)); if (m) hits.push({ g, m: m[0], len: m[0].length }); }));
    hits.sort((a, b) => b.len - a.len);
    for (const h of hits) {
      if (!n.includes(h.m)) continue;
      n = n.replace(h.m, ' ');
      if (!out.some((c) => c.label === h.g.label)) out.push({ label: h.g.label, terms: [...new Set([h.m.trim(), ...h.g.terms])], role, weight: h.g.generic ? 0.35 : 1, generic: !!h.g.generic, asked: h.m.trim() });
    }
    n.split(' ').filter((w) => w.length > 2 && !isStop(w) && !/^\d+$/.test(w)).forEach((w) => {
      const st = stem(w);
      if (VERB.test(w) || out.some((c) => c.terms.some((x) => stem(x) === st))) return;
      const generic = GENERIC.has(st);
      out.push({ label: w, terms: [w], role, weight: generic ? 0.35 : 1, generic, asked: w });
    });
  };
  take(focus, 'focus'); take(outcome, 'outcome');
  return out;
}
export const keywordQuery = (q) => { const k = norm(q).split(' ').filter((w) => !isStop(w) && (w.length > 1)); return k.length ? k.join(' ') : String(q || '').trim(); };
const FULL = { telecommut: 'telecommuting', advertis: 'advertising', sustainab: 'sustainability', innovativ: 'innovative', trustworth: 'trustworthy' }; // lexicon stems → real words
/** Boolean query for sources that support it: all focus concepts AND any outcome concept. */
export function booleanQuery(concepts, wrap = (x) => x) {
  const grp = (c) => `(${c.terms.filter((x) => /[a-z]/i.test(x)).slice(0, 8).map((x) => `"${FULL[x] || x}"`).map(wrap).join(' OR ')})`;
  const latin = concepts.filter((c) => c.terms.some((x) => /[a-z]/i.test(x)));
  const focus = latin.filter((c) => c.role === 'focus' && !c.generic).slice(0, 3);
  const outc = latin.filter((c) => c.role === 'outcome' && !c.generic).slice(0, 4);
  const parts = focus.map(grp);
  if (outc.length) parts.push(`(${outc.map(grp).join(' OR ')})`);
  return parts.length >= 2 ? parts.join(' AND ') : '';
}
