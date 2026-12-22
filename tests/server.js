// Local stand-in for Vercel: static files plus /api functions with the same req/res helpers. MOCK=1 answers literature calls from tests/mock.js.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path'; import { fileURLToPath } from 'node:url';
const root = join(fileURLToPath(import.meta.url), '../..'), port = +process.env.PORT || 5173; const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
if (process.env.MOCK) { const { mockFetch } = await import('./mock.js'); globalThis.fetch = mockFetch; }
const api = { ai: (await import('../api/ai.js')).default, source: (await import('../api/source.js')).default };
http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host}`); const m = /^\/api\/(\w+)$/.exec(u.pathname);
  if (m && api[m[1]]) { req.query = Object.fromEntries(u.searchParams); const c = []; for await (const x of req) c.push(x); const b = Buffer.concat(c).toString(); try { req.body = b && JSON.parse(b); } catch { req.body = b; } res.status = (s) => { res.statusCode = s; return res; }; res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); return res; }; res.send = (x) => { res.end(x); return res; }; try { await api[m[1]](req, res); } catch (e) { console.error(e); if (!res.headersSent) res.status(500).json({ error: 'server error' }); } return; }
  const f = normalize(join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname))); if (!f.startsWith(root)) { res.statusCode = 403; return res.end(); }
  try { const d = await readFile(f); res.setHeader('Content-Type', MIME[extname(f)] || 'application/octet-stream'); res.setHeader('Cache-Control', 'no-store'); res.end(d); } catch { res.statusCode = 404; res.end('Not found'); }
}).listen(port, () => console.log(`http://localhost:${port}`));
