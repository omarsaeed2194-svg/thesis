// Optional Firebase sync. The SDK is only downloaded when the user has connected their own project.
// Documents keep the v1 fields, so an older copy of the app can still read them; the full state travels in `v2`.
import { KEY_FB, migrateV1, normalise } from './store.js';
const VER = '10.12.2', SDK = ['app', 'auth', 'firestore'].map((n) => `https://www.gstatic.com/firebasejs/${VER}/firebase-${n}-compat.js`);
let hooks = null, db = null, auth = null, user = null, ws = '', un = null, unAuth = null, timer = null, seen = 0;
export const init = (h) => { hooks = h; const s = savedConfig(); if (s?.config) connect(s.config, s.workspaceId, false).catch((e) => status('error', e.message)); };
export function savedConfig() { try { return JSON.parse(localStorage.getItem(KEY_FB) || 'null'); } catch { return null; } }
const status = (state, msg = '') => hooks.status({ state, msg, user: user ? user.email || user.uid : '' });
export function parseConfig(raw) {
  if (raw && typeof raw === 'object') return raw; const s = String(raw || ''), a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) throw new Error('That is not a firebaseConfig object.'); const body = s.slice(a, b + 1);
  try { return JSON.parse(body); } catch { return JSON.parse(body.replace(/^\s*\/\/.*$/gm, '').replace(/'([^'\\]*)'/g, '"$1"').replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/,\s*}/g, '}')); }
}
const script = (src) => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => { el.remove(); no(new Error('The Firebase library could not be downloaded.')); }; document.head.append(el); });
export async function connect(raw, workspaceId = 'default-thesis', keep = true) {
  const cfg = parseConfig(raw); if (!cfg.apiKey || !cfg.projectId) throw new Error('firebaseConfig needs apiKey and projectId.'); status('loading'); try { for (const s of SDK) await script(s); } catch (e) { status('error', e.message); throw e; }
  const fb = globalThis.firebase, name = `sp_${cfg.projectId}`, app = fb.apps.find((a) => a.name === name) || fb.initializeApp(cfg, name); db = app.firestore(); auth = app.auth(); ws = (workspaceId || 'default-thesis').trim(); if (keep) localStorage.setItem(KEY_FB, JSON.stringify({ config: cfg, workspaceId: ws })); unAuth?.(); unAuth = auth.onAuthStateChanged((u) => { user = u || null; listen(); });
}
const ref = () => (!db ? null : user ? db.collection('scholarpulse_users').doc(user.uid) : db.collection('scholarpulse_workspaces').doc(ws.replace(/[^a-zA-Z0-9_-]/g, '-')));
function apply(d) { if (!d) return; let st; try { st = d.v2 ? normalise(JSON.parse(d.v2)) : migrateV1(d); } catch { return status('error', 'The cloud copy could not be read. Your local work is unchanged.'); } st.updatedAt = d.updatedAt || Date.now(); hooks.keep(); seen = st.updatedAt; hooks.apply(st); }
function listen() { un?.(); const r = ref(); if (!r) return; status('syncing'); un = r.onSnapshot((s) => { if (!s.exists) return push(); const d = s.data(), mine = hooks.state().updatedAt || 0; if ((d.updatedAt || 0) > mine && d.updatedAt !== seen) apply(d); else if ((d.updatedAt || 0) < mine && !timer) schedule(); status('synced'); }, (e) => status('error', e.message)); }
export function payload(S) {
  const pr = S.projects.find((p) => p.id === S.activeId) || S.projects[0], ps = Object.values(pr.papers).filter((p) => p.lib);
  return JSON.parse(JSON.stringify({ activeThesisTitle: pr.title, library: ps.map((p) => ({ id: p.id, title: p.title, authors: p.authors, year: p.year, venue: p.venue, abstract: p.abstract, doi: p.doi, citations: p.citations || 0, oa: !!p.oa, collection: p.collections?.[0] || '', notes: p.notes || '', stance: p.stance || 'undecided' })), collections: pr.collections, matrix: pr.matrix, draftSections: pr.sections, citedIds: pr.cited, searchHistory: pr.history, targetWords: pr.targetWords, updatedAt: S.updatedAt || Date.now(), v2: JSON.stringify(S) }));
}
export async function push(loud) { clearTimeout(timer); timer = null; const r = ref(); if (!r) return; const body = payload(hooks.state()); if (body.v2.length > 950000) { delete body.library; if (body.v2.length > 1000000) return status('error', 'This workspace is larger than Firestore’s 1 MB document limit. Use the backup file instead.'); } try { status('syncing'); seen = body.updatedAt; await r.set(body, { merge: true }); status('synced'); if (loud) hooks.toast('push'); } catch (e) { status('error', e.message); } }
export async function pull(loud) { const r = ref(); if (!r) return; try { status('syncing'); const s = await r.get(); if (s.exists) apply(s.data()); status('synced'); if (loud) hooks.toast(s.exists ? 'pull' : 'none'); } catch (e) { status('error', e.message); } }
export function schedule() { if (!db) return; clearTimeout(timer); timer = setTimeout(() => push(), 1500); }
export async function signIn(email, pw, create) { try { await (create ? auth.createUserWithEmailAndPassword(email, pw) : auth.signInWithEmailAndPassword(email, pw)); } catch (e) { hooks.toast('error', e.message); } }
export const signOut = () => auth?.signOut();
export function disconnect() { clearTimeout(timer); timer = null; un?.(); unAuth?.(); un = unAuth = db = auth = user = null; localStorage.removeItem(KEY_FB); status('off'); }
