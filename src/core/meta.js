// Meta-analysis: inverse-variance fixed effect and DerSimonian–Laird random effects.
const Z = 1.959963984540054;
export const MEASURES = {
  SMD: { log: false, null: 0, en: 'Standardised mean difference (d or g)', ar: 'الفرق المعياري بين المتوسطين (d أو g)' }, MD: { log: false, null: 0, en: 'Mean difference', ar: 'الفرق بين المتوسطين' },
  r: { fisher: true, null: 0, en: 'Correlation (r)', ar: 'معامل الارتباط (r)' }, OR: { log: true, null: 1, en: 'Odds ratio', ar: 'نسبة الأرجحية' }, RR: { log: true, null: 1, en: 'Risk ratio', ar: 'نسبة الخطر' },
};
function lgamma(x) { const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x; const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5); let ser = 1.000000000190015; for (const c of g) ser += c / ++y; return -tmp + Math.log((2.5066282746310005 * ser) / x); }
/** Upper tail of chi-square. */
export function chi2sf(x, df) {
  if (x <= 0) return 1; const a = df / 2, z = x / 2;
  if (z < a + 1) { let sum = 1 / a, term = sum; for (let n = 1; n < 500; n++) { term *= z / (a + n); sum += term; if (term < sum * 1e-14) break; } return 1 - sum * Math.exp(-z + a * Math.log(z) - lgamma(a)); }
  let b = z + 1 - a, c = 1e300, d = 1 / b, h = d; for (let i = 1; i < 500; i++) { const an = -i * (i - a); b += 2; d = 1 / (an * d + b); c = b + an / c; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break; } return Math.exp(-z + a * Math.log(z) - lgamma(a)) * h;
}
export function normSf2(z) { return chi2sf(z * z, 1); }
function tQuantile975(df) { // bisection on the t CDF by Simpson integration
  const k = Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2)) / Math.sqrt(df * Math.PI), f = (x) => k * (1 + (x * x) / df) ** (-(df + 1) / 2);
  const cdf = (x) => { const n = 400, h = x / n; let s = f(0) + f(x); for (let i = 1; i < n; i++) s += f(i * h) * (i % 2 ? 4 : 2); return 0.5 + (s * h) / 3; };
  let lo = 0, hi = 700; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (cdf(m) < 0.975) lo = m; else hi = m; } return (lo + hi) / 2;
}
export function toScale(m, x) { return MEASURES[m].log ? Math.log(x) : MEASURES[m].fisher ? Math.atanh(x) : x; }
export function fromScale(m, x) { return MEASURES[m].log ? Math.exp(x) : MEASURES[m].fisher ? Math.tanh(x) : x; }
export function validate(s, m) {
  const v = ['es', 'lo', 'hi'].map((k) => (s[k] === '' || s[k] == null ? NaN : Number(s[k]))); const M = MEASURES[m];
  if (v.some(Number.isNaN)) return 'missing'; if (!(v[1] < v[2]) || v[0] < v[1] || v[0] > v[2]) return 'order';
  if (M.log && v[1] <= 0) return 'ratio'; if (M.fisher && (v[1] <= -1 || v[2] >= 1)) return 'range'; return '';
}
export function analyse(studies, measure = 'SMD') {
  const ok = studies.filter((s) => !validate(s, measure)).map((s) => { const y = toScale(measure, +s.es), lo = toScale(measure, +s.lo), hi = toScale(measure, +s.hi); const se = (hi - lo) / (2 * Z); return { ...s, y, se, w: 1 / (se * se), skew: Math.abs((lo + hi) / 2 - y) / (hi - lo) }; });
  const k = ok.length; if (k < 2) return { k, studies: ok };
  const pool = (ws) => { const W = ws.reduce((a, b) => a + b, 0), y = ok.reduce((a, s, i) => a + s.y * ws[i], 0) / W, se = Math.sqrt(1 / W); return { y, se, lo: y - Z * se, hi: y + Z * se, p: normSf2(y / se), W }; };
  const fw = ok.map((s) => s.w), fixed = pool(fw), Q = ok.reduce((a, s) => a + s.w * (s.y - fixed.y) ** 2, 0), df = k - 1;
  const C = fixed.W - fw.reduce((a, w) => a + w * w, 0) / fixed.W, tau2 = Math.max(0, (Q - df) / C), rw = ok.map((s) => 1 / (s.se ** 2 + tau2)), random = pool(rw);
  const pi = k >= 3 ? (() => { const tq = tQuantile975(k - 2), h = tq * Math.sqrt(tau2 + random.se ** 2); return { lo: fromScale(measure, random.y - h), hi: fromScale(measure, random.y + h) }; })() : null;
  const back = (r) => ({ es: fromScale(measure, r.y), lo: fromScale(measure, r.lo), hi: fromScale(measure, r.hi), p: r.p, se: r.se });
  return { k, measure, n: ok.reduce((a, s) => a + (Number(s.n) || 0), 0), studies: ok.map((s, i) => ({ ...s, wf: fw[i] / fixed.W, wr: rw[i] / random.W })), fixed: back(fixed), random: back(random), Q, df, pQ: chi2sf(Q, df), tau2, I2: Q > 0 ? Math.max(0, (Q - df) / Q) * 100 : 0, pi };
}
