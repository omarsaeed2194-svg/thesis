// Bilingual text lives next to where it is used: t('English', 'العربية').
// Keeping both languages on one line means a string can never exist in only one of them.
let lang = 'en';
export const getLang = () => lang;
export const isRTL = () => lang === 'ar';
export function setLang(l) {
  lang = l === 'ar' ? 'ar' : 'en';
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }
}
const ONE = /(?<![\d.,])1 (paper|record|duplicate|citation|reference|word|row|gap|project|abstract|source|match|weak match)(?:e?s)\b/g;
export const t = (en, ar) => (lang === 'ar' && ar != null ? ar : typeof en === 'string' ? en.replace(ONE, '1 $1') : en);
const loc = () => (lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
export const num = (n, d = 0) => (n == null || Number.isNaN(Number(n)) ? '–' : Number(n).toLocaleString(loc(), { maximumFractionDigits: d }));
export const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');
export const dateTime = (ts) => (ts ? new Date(ts).toLocaleString(loc(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–');
export const hasArabic = (s) => /[\u0600-\u06FF]/.test(String(s || ''));
/** Text direction for user/paper content, independent of the interface language. */
export const dirOf = (s) => {
  const m = String(s || '').match(/[A-Za-z\u0600-\u06FF]/);
  return m && /[\u0600-\u06FF]/.test(m[0]) ? 'rtl' : 'ltr';
};
