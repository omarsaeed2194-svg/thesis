// GET /api/source?source=openalex&op=search&q=...  → JSON from the upstream source.
// Not an open proxy: only the operations in buildUrl() can be requested. Keys come from environment variables.
import { buildUrl } from '../src/core/sources.js';
import { sameSite, limited } from '../lib/guard.js';

export default async function handler(req, res) {
  const { source, op, ...args } = req.query || {};
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const fail = (code, kind, error) => { res.setHeader('Cache-Control', 'no-store'); return res.status(code).json({ kind, error }); };
  // The source's own failures are data the app displays, so they travel as 200 with a status field rather than as a broken request.
  const upstream = (status, kind, error) => { res.setHeader('Cache-Control', 'no-store'); return res.status(200).json({ failed: true, status, kind, error }); };
  if (req.method !== 'GET') return fail(405, 'bad', 'GET only');
  if (!sameSite(req)) return fail(403, 'bad', 'Cross-site requests are not allowed');
  if (limited(req, 'source', 120)) return fail(429, 'rate', 'Too many requests from this address. Wait a minute.');
  let url = buildUrl(String(source), String(op), args);
  if (!url) return fail(400, 'bad', 'Unsupported source, operation or parameters');
  const env = process.env, headers = { Accept: 'application/json', 'User-Agent': 'ScholarPulse/2 (thesis research tool)' };
  if (source === 'openalex' && env.OPENALEX_API_KEY) url += `&api_key=${encodeURIComponent(env.OPENALEX_API_KEY)}`;
  if (source === 's2' && env.SEMANTIC_SCHOLAR_API_KEY) headers['x-api-key'] = env.SEMANTIC_SCHOLAR_API_KEY;
  if (source === 'crossref' && env.CONTACT_EMAIL) url += `${url.includes('?') ? '&' : '?'}mailto=${encodeURIComponent(env.CONTACT_EMAIL)}`;
  if (source === 'core') { if (!env.CORE_API_KEY) return upstream(503, 'key', 'CORE_API_KEY is not set on the server'); headers.Authorization = `Bearer ${env.CORE_API_KEY}`; }
  try {
    let r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
    if (r.status === 429 && source === 's2') { await new Promise((ok) => setTimeout(ok, 1500)); r = await fetch(url, { headers, signal: AbortSignal.timeout(15000) }); }
    if (!r.ok) {
      const kind = r.status === 429 ? 'rate' : r.status === 401 || r.status === 403 ? 'key' : r.status === 404 ? 'notfound' : 'http';
      return upstream(r.status, kind, `${source} answered HTTP ${r.status}`);
    }
    const data = await r.json();
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=600');
    return res.status(200).json(data);
  } catch (e) { return upstream(504, e.name === 'TimeoutError' ? 'timeout' : 'network', `${source} did not answer`); }
}
