// Behaviour beyond the acceptance list: migration, failure states, AI honesty, projects, versions, saved-search diff.
// Needs a server started with MOCK=1 GEMINI_API_KEY=test PORT=5174
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5174/', OUT = process.env.OUT || '/tmp';
const Q = 'Does hybrid remote work increase employee productivity and retention?';
let bad = 0; const errs = [];
const ok = (n, v, x = '') => { if (!v) bad++; console.log(`${v ? 'PASS' : 'FAIL'} ${n} ${x}`); };

(async () => {
  const b = await chromium.launch();
  const open = async (init) => {
    const c = await b.newContext({ viewport: { width: 1300, height: 850 } }); if (init) await c.addInitScript(init);
    const p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(BASE); await p.waitForTimeout(300); return p;
  };
  const go = async (p, r) => { await p.evaluate((x) => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); location.hash = `#/${x}`; }, r); await p.waitForTimeout(150); };
  const ask = async (p, q) => { await p.fill('#q', q); await p.press('#q', 'Enter'); await p.waitForTimeout(100); await p.waitForSelector('#kpis,.empty'); };
  const st = (p) => p.evaluate(async () => { await new Promise((r) => setTimeout(r, 350)); return JSON.parse(localStorage.getItem('scholarpulse_v2')); });

  const migration = async () => {
    const v1 = { theme: 'dark', activeThesisTitle: 'My old thesis', library: [{ id: 'p1', title: 'Hybrid work and <img src=x onerror="window.pwned=1"> retention', authors: ['Smith, Jane'], year: 2020, venue: 'J', abstract: 'No abstract indexed', stance: 'yes', collection: 'Methodology', notes: 'my note', citations: 3, source: 'CrossRef' }], collections: ['Methodology'], matrix: [{ id: 'm', paperId: 'p1', citation: 'Smith (2020)', year: 2020, findings: 'No abstract indexed', limitations: 'mine' }], draftSections: [{ id: 'sec_lit', title: 'Literature', content: 'Known (Smith, 2020).' }], citedIds: [], searchHistory: ['old q'], targetWords: 8000 };
    const p = await open(`localStorage.setItem('scholarpulse_v1', ${JSON.stringify(JSON.stringify(v1))})`);
    await go(p, 'library'); const t = await p.innerText('#view');
    ok('v1 library appears with notes', /Hybrid work and/.test(t) && (await p.inputValue('[data-input=note]')) === 'my note');
    ok('v1 stance waits for confirmation', /came from the previous version/.test(t));
    ok('markup in a title is inert', !(await p.evaluate(() => window.pwned)));
    await go(p, 'matrix'); ok('placeholder does not reach the matrix', !/No abstract indexed/.test(await p.innerText('#view table')));
    await go(p, 'draft'); await p.click('[data-act=linkOld]'); ok('old plain-text citation links to its paper', /\[@smith2020\]/.test(await p.inputValue('#ed')));
    ok('v1 copy untouched', await p.evaluate(() => localStorage.getItem('scholarpulse_v1').includes('My old thesis')));
  };

  const failure = async () => {
    const p = await open(); await p.route('**/api/source**', (r) => r.fulfill({ json: { failed: true, status: 429, kind: 'rate', error: 'x' } }));
    await ask(p, Q); ok('total failure is stated, with no papers shown', /No source answered/.test(await p.innerText('#view')) && !(await p.locator('.paper').count()));
    await p.click('[data-act=sample]'); await p.waitForSelector('#kpis');
    ok('sample is labelled on every card', (await p.locator('.paper').count()) === (await p.locator('.paper .chip', { hasText: 'not a real paper' }).count()));
    ok('sample has no DOI links', !(await p.locator('.paper a[href*="doi.org"]').count()));
  };

  const work = async () => {
    const p0 = await open(); await ask(p0, Q); await p0.click('[data-act=saveSearch]'); const s0 = await st(p0); s0.projects[0].saved[0].keys = s0.projects[0].saved[0].keys.slice(2);
    const p = await open(`if (!localStorage.getItem('scholarpulse_v2')) localStorage.setItem('scholarpulse_v2', ${JSON.stringify(JSON.stringify(s0))})`);
    await go(p, 'saved'); await p.click('[data-act=rerun]'); await p.waitForFunction(() => /2 new since/.test(document.querySelector('#view').innerText)); ok('saved search reports exactly the 2 new papers', true);
    await go(p, 'copilot'); await p.waitForTimeout(300); await p.locator('[data-act=chatAsk]').first().click(); await p.waitForSelector('#chat .msg:not(.me) .read'); const t = await p.innerText('#chat');
    ok('AI answer is labelled', /AI-generated/.test(t)); ok('AI citation to a paper not held is flagged', /match no paper you hold: 99/.test(t)); ok('AI citations open real records', (await p.locator('#chat [data-act=open]').count()) === 2);
    await go(p, 'draft'); await p.fill('#ed', 'version one'); await p.click('[data-act=snap]'); await p.fill('#ed', 'version two'); await p.waitForTimeout(300); await p.click('[data-act=snaps]'); await p.locator('[data-act=snapBack]').first().click(); ok('version restore', (await p.inputValue('#ed')) === 'version one');
    await p.click('.plate'); await p.click('[data-act=projNew]'); await p.fill('#pv', 'Second thesis'); await p.click('#pf .pri'); await p.waitForTimeout(200); await go(p, 'draft'); ok('second project starts empty', (await p.inputValue('#ed')) === '');
    await p.click('.plate'); await p.locator('#projs [data-act=projOpen]').click(); await go(p, 'draft'); ok('first project kept its draft', (await p.inputValue('#ed')) === 'version one'); ok('two projects stored', (await st(p)).projects.length === 2);
    await p.keyboard.press('Control+k'); await p.fill('#cmd input', 'ieee'); await p.keyboard.press('Enter'); ok('command palette runs actions', (await st(p)).settings.style === 'ieee');
    await go(p, 'search'); await p.locator('h1').click(); await p.keyboard.press('?'); ok('? opens keyboard help', /Keyboard shortcuts/.test(await p.innerText('dialog[open]'))); await p.keyboard.press('Escape');
    await p.click('[data-act=tab][data-v=gaps]'); await p.locator('[data-act=useGap]').first().click(); await p.waitForTimeout(200); ok('gap feeds questions and model', (await p.locator('[data-blur=rqEdit]').count()) >= 3 && !!(await p.inputValue('#m-iv')));
    await p.fill('#m-med', 'autonomy'); await p.fill('#m-mod', 'tenure'); await p.selectOption('[data-k=modOn]', 'a'); ok('estimator updates', /PROCESS Model 7/.test(await p.innerText('#est'))); await p.screenshot({ path: `${OUT}/angle.png`, fullPage: true });
    await go(p, 'search'); await p.click('[data-act=tab][data-v=papers]'); for (const [i, s] of [[0, 'support'], [1, 'oppose'], [2, 'support']]) await p.locator('.paper').nth(i).locator(`[data-act=stance][data-v=${s}]`).click();
    for (const x of ['evidence', 'analysis']) { await p.click(`[data-act=tab][data-v=${x}]`); await p.screenshot({ path: `${OUT}/${x}.png`, fullPage: true }); }
    await p.click('[data-act=tab][data-v=papers]'); await p.locator('.paper h3 button').first().click(); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/drawer.png` });
  };
  await Promise.all([migration, failure, work].map((j) => j().catch((e) => ok(j.name, false, e.message.split('\n').slice(0, 3).join(' ')))));
  ok('no script errors', !errs.length, errs.slice(0, 3).join(' | ')); await b.close(); process.exit(bad ? 1 : 0);
})();
