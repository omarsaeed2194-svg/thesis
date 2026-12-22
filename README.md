# ScholarPulse

A thesis workspace: live literature search, PRISMA screening, citation graph, evidence tables, meta-analysis, drafting and export. English and Arabic.

Every figure on screen is computed from records that were fetched or imported, or is labelled as a heuristic with its method. Consensus counts only papers you tagged yourself, and always shows n.

## Deploy on Vercel

Import the repository and deploy. There is no build step and no required setting: framework preset "Other", no build command, no output directory.

The app works with no environment variables. These optional ones widen coverage or turn on AI. Set them in Vercel under Settings, Environment Variables, then redeploy. Never put values in the repository.

| Name | What it does | Without it |
|---|---|---|
| `GEMINI_API_KEY` | AI in the Copilot, Evidence, Gaps, Angle and model, Draft and paper details, for every visitor | The Copilot answers with rules computed from your papers, labelled as not AI; the other AI buttons explain how to connect |
| `GEMINI_MODEL` | Overrides the default model name | `gemini-flash-latest` |
| `OPENALEX_API_KEY` | OpenAlex's own daily allowance (free key) | A small shared allowance; the app says when it runs out |
| `SEMANTIC_SCHOLAR_API_KEY` | Your own Semantic Scholar rate limit | Often shown as "rate-limited", because the keyless pool is shared by everyone |
| `CORE_API_KEY` | Turns on CORE | CORE is shown as "needs a server key" |
| `CONTACT_EMAIL` | Sent to Crossref and OpenAlex as polite contact | Nothing is sent |

After adding or changing a key, redeploy: Vercel applies variables only to new deployments. Then use Settings, AI model, Test the connection. It makes one real call and names the cause if Google refuses.

If you set `GEMINI_API_KEY`, anyone who can open the site can use your quota. `lib/guard.js` refuses calls from other sites and limits calls per address, but that limit lives in memory per function instance. For a public site, also set a spending cap with Google or turn on Vercel's deployment protection.

## Structure

The old app was one 2,600-line `index.html`. It is now native ES modules, with no bundler, so Vercel still serves plain files.

```
index.html          shell
styles/  fonts/     design, self-hosted fonts
src/core/           logic without the page: search, ranking, statistics, citations, imports, exports, state
src/ui/             DOM helpers, charts, graph
src/views/          one function per page
src/app.js          operations on the state
src/main.js         navigation, keyboard, command palette
api/source.js       proxy for the literature databases (holds their keys)
api/ai.js           proxy for the AI model (holds its key)
legacy/             the original single-file app, not deployed
```

## Your saved data

- The old workspace (`scholarpulse_v1` in localStorage) is read once and converted to `scholarpulse_v2`. The old entry is never changed or deleted.
- Old stances were guessed by the app, so they arrive as suggestions to confirm and do not count towards consensus.
- "No abstract indexed" text stored as if it were an abstract or a finding is removed.
- localStorage belongs to one web address. Work carries over only if the new version is served from the same address as the old one. Otherwise use Settings, Backup.

## Run and test locally

Needs Node 20 or later. The browser tests need Playwright.

```bash
npm run dev
```

```bash
npm test
```

```bash
LIVE=1 node tests/e2e.cjs
```

`tests/server.js` stands in for Vercel. With `MOCK=1` it answers from invented records in `tests/mock.js`, so tests run offline; drop `LIVE=1` in that case. `tests/extra.cjs` covers migration, failure states, projects and versions. `tests/ai.cjs` covers the AI features with a simulated model. Behind an HTTP proxy, add `NODE_USE_ENV_PROXY=1` to the server.

## Limits

- Design, sample size, wording cues and the evidence rubric are read from titles and abstracts, not full texts.
- The citation graph shows links between papers you hold. Links come from OpenAlex and are incomplete for some papers.
- Screening is one title-and-abstract stage by one reviewer.
- The GRADE-style certainty does not assess publication bias or indirectness.
