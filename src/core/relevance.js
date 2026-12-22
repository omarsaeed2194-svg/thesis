// Explainable relevance. Topic match decides; recency and citations can only reorder papers that already match.
import { norm, conceptsOf, conceptMatches, clamp } from './text.js';

export function scoreRelevance(p, question, concepts = conceptsOf(question), now = new Date().getFullYear()) {
  const title = norm(p.title), abs = norm(p.abstract);
  const total = concepts.reduce((s, c) => s + c.weight, 0) || 1;
  const hits = concepts.map((c) => ({ label: c.label, asked: c.asked, role: c.role, generic: c.generic, weight: c.weight, title: conceptMatches(c, title), abstract: !!abs && conceptMatches(c, abs) }));
  const sum = (f) => hits.filter(f).reduce((s, h) => s + h.weight, 0);
  const titleCov = sum((h) => h.title) / total, absCov = sum((h) => h.abstract) / total, anyCov = sum((h) => h.title || h.abstract) / total;
  const focus = hits.filter((h) => h.role === 'focus'), fTot = focus.reduce((s, h) => s + h.weight, 0) || 1;
  const focusCov = focus.filter((h) => h.title || h.abstract).reduce((s, h) => s + h.weight, 0) / fTot;
  const outs = hits.filter((h) => h.role === 'outcome' && !h.generic), outHit = !outs.length || outs.some((h) => h.title || h.abstract);
  // With no abstract only the title can be checked, so the topic score is capped instead of guessed.
  const topic = abs ? 0.45 * titleCov + 0.35 * absCov + 0.2 * Math.min(focusCov, anyCov) : 0.8 * titleCov;
  const age = p.year ? Math.max(0, now - p.year) : null;
  const recency = age == null ? null : clamp(1 - age / 20, 0, 1);
  const perYear = p.citations == null ? null : p.citations / Math.max(1, (age ?? 10) + 1);
  const cites = perYear == null ? null : clamp(Math.log10(perYear + 1) / 2.3, 0, 1);
  let band = focusCov >= 0.99 && outHit && anyCov >= 0.6 ? 'strong' : focusCov >= 0.5 && anyCov >= 0.5 ? 'partial' : 'weak';
  if (!abs && band === 'strong' && titleCov < 0.6) band = 'partial';
  const base = { strong: 2, partial: 1, weak: 0 }[band];
  const score = Math.round(100 * (0.8 * topic + 0.08 * (recency ?? 0) + 0.12 * (cites ?? 0) * Math.min(1, topic * 1.6)));
  return { score, band, topic, titleCov, absCov, focusCov, anyCov, recency, cites, perYear, hits, missing: hits.filter((h) => !h.title && !h.abstract).map((h) => h.asked), noAbstract: !abs, sortKey: base * 1000 + score };
}
