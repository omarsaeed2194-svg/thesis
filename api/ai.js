// POST /api/ai {prompt, papers:[{n,cite,title,design,stance,text}], facts, lang} → {text, model, cut}
// POST /api/ai {test:true} → a one-word real call, so Settings can prove the key works.
// GET  /api/ai → {configured, name} so the app can say honestly whether a key is present. Key values never leave the server.
import { sameSite, limited } from '../lib/guard.js';
import { runGemini } from '../src/core/ai.js';

const NAMES = ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY'];
const clean = (v) => String(v || '').trim().replace(/^\w+\s*=\s*/, '').replace(/^["']|["']$/g, '').trim();
/** The documented name first; then a misnamed variable, if its name mentions Gemini and its value looks like a Google key. */
export function findKey(env = process.env) {
  for (const n of NAMES) if (clean(env[n])) return { name: n, key: clean(env[n]) };
  const n = Object.keys(env).find((k) => /gemin/i.test(k) && /^(AIza|AQ\.)/.test(clean(env[k]))); return n ? { name: n, key: clean(env[n]) } : null;
}
const STATUS = { quota: 429, timeout: 504 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store'); const k = findKey(), model = clean(process.env.GEMINI_MODEL);
  if (req.method === 'GET') return res.status(200).json({ configured: !!k, name: k?.name || null });
  if (req.method !== 'POST') return res.status(405).json({ kind: 'bad' });
  if (!sameSite(req)) return res.status(403).json({ kind: 'bad' });
  if (!k) return res.status(503).json({ kind: 'nokey' });
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const test = body?.test === true; if (test) body = { prompt: 'Reply with the single word: ready' };
  if (limited(req, test ? 'aitest' : 'ai', test ? 5 : 12)) return res.status(429).json({ kind: 'slow' });
  if (!body || typeof body.prompt !== 'string' || !body.prompt.trim() || JSON.stringify(body).length > 120000) return res.status(400).json({ kind: 'bad' });
  try { return res.status(200).json(await runGemini(k.key, body, { model, timeout: test ? 25000 : 52000 })); } catch (e) { console.error('ai', e.kind || 'error', e.status || ''); return res.status(STATUS[e.kind] || 502).json({ kind: e.kind || 'http', status: e.status || 0 }); }
}
