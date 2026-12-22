// POST /api/ai {prompt, papers:[{n,cite,title,design,stance,text}], facts, lang} → {text, model}
// GET  /api/ai → {configured} so the app can say honestly whether a model is available.
import { sameSite, limited } from '../lib/guard.js';
import { buildAiRequest, readAi, DEFAULT_MODEL } from '../src/core/ai.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const key = process.env.GEMINI_API_KEY, model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  if (req.method === 'GET') return res.status(200).json({ configured: !!key, model: key ? model : null });
  if (req.method !== 'POST') return res.status(405).json({ kind: 'bad', error: 'POST only' });
  if (!sameSite(req)) return res.status(403).json({ kind: 'bad', error: 'Cross-site requests are not allowed' });
  if (!key) return res.status(503).json({ kind: 'key', error: 'GEMINI_API_KEY is not set on the server' });
  if (limited(req, 'ai', 12)) return res.status(429).json({ kind: 'rate', error: 'Too many AI requests. Wait a minute.' });
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body.prompt !== 'string' || !body.prompt.trim() || JSON.stringify(body).length > 120000) return res.status(400).json({ kind: 'bad', error: 'Missing or oversized request' });
  const rq = buildAiRequest(body, model);
  try {
    const r = await fetch(rq.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(rq.body), signal: AbortSignal.timeout(50000) });
    if (!r.ok) return res.status(r.status === 429 ? 429 : 502).json({ kind: r.status === 429 ? 'rate' : 'http', error: `The AI provider answered HTTP ${r.status}` });
    const text = readAi(await r.json());
    if (!text) return res.status(502).json({ kind: 'http', error: 'The AI provider returned an empty answer' });
    return res.status(200).json({ text, model });
  } catch (e) { return res.status(504).json({ kind: 'timeout', error: 'The AI provider did not answer in time' }); }
}
