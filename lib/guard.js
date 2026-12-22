// Basic protection for the serverless functions. The limiter is per warm instance, so it slows abuse; it is not a hard quota.
const hits = new Map();
export function sameSite(req) {
  const h = req.headers || {}; const site = h['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return false;
  if (h.origin) { try { return new URL(h.origin).host === (h['x-forwarded-host'] || h.host); } catch { return false; } }
  return true;
}
export function limited(req, bucket, perMinute) {
  const ip = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || '?').split(',')[0].trim();
  const k = `${bucket}:${ip}`, now = Date.now(); if (hits.size > 5000) hits.clear();
  const a = (hits.get(k) || []).filter((x) => now - x < 60000); a.push(now); hits.set(k, a);
  return a.length > perMinute;
}
