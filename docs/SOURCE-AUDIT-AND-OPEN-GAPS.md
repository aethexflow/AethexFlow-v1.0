# File-level source audit and provenance — 2026-09-17

**Inspected source:** prior sanitized RC12 snapshot at `/mnt/data/AethexFlow-AI-PRIVATE-REPO-SANITIZED`. This is not the owner's currently edited local Git HEAD and not verified production. Earlier accessible project materials: 2026-09-11 AethexFlow master blueprint, 2026-09-16 company-grade plan/Phase0 report, 2026-09-17 portable working memory, existing RC12 memory setup. Accessible historical conversation context was consulted; a complete raw export of all conversations was NOT available. The newest explicit owner intent supersedes stale percentages, but verified source/deployment state still needs proof.

## Directly observed in inspected snapshot
| Files | Observed fact | Important gap / gate |
|---|---|---|
| `package.json`, `modern/src/`, `netlify/functions/` | Real TypeScript SPA + Netlify server source, not merely instructions; checks/build/test scripts present. | NOT SvelteKit; do not rewrite SPA before functional baseline; live HEAD/deploy unknown. |
| `netlify/functions/memory.mjs`, `_memory-core.mjs`, `_memory-auth.mjs` | Online memory API, config validation, server encryption, scoped core/user, CRUD/revisions; `/api/memory?action=status` in this *older snapshot* calls `configuration()` which may throw on missing keys. | Owner-reported Copilot targeted fix may already repair this in CURRENT workspace; preserve it, verify diff and tests, do not restore older version. |
| `supabase/migrations/20260916_private_memory.sql`, `tests/memory.test.mjs` | SQL tables/grants/RLS and simulated memory DB/auth/encryption tests exist. | Actual Supabase migration, two-account live isolation, key recovery and restore not verified. |
| `modern/src/memory.ts` | Memory UI with candidate/approve/version/archive/restore/delete and legacy import as Candidates. | Real PDF/DOCX/audio ingestion, semantic search and full account projects/chat sync not in evidence. |
| `netlify/functions/knowledge-lib.js`, `owner-training.js` | Separate legacy Netlify Blobs lexical owner teaching and source-map starter records. | In online mode `ai.js` switches to scoped memory instead; unify teaching pipeline carefully, no legacy trusted/public bypass. Seeded source maps are NOT full books/Quran/hadith corpus. |
| `netlify/functions/ai.js`, `ai-lib/orchestrator.js`, `providers.js` | Aethex identity, prompt planning, server memory retrieval, provider calls/fallback, search, owner-question queue. | No directly observed server-controlled real tool/connector invocation *inside* AI request loop; `body.toolContext` is provided by request and cannot count as proof of execution. |
| `providers.js` | Configured adapters for OpenRouter/OpenAI/Gemini/Anthropic/Hugging Face/custom compatible endpoint. Existing route ordering and public default differ from desired own-runtime-first behavior. | No evidence of an Aethex-hosted inference instance/weights, fine-tuning or licensing benchmark. Provider names in code are not proof of active API calls. |
| `connector-lib.js`, `connector-oauth.js`, `connector-action.js`, `modern/src/connectors.ts` | 8 connector integrations with OAuth-related code, encrypted session cookie and read/write actions. | Real OAuth, durable per-user scoped token vault/authorization across account switching, server-approved write confirmation and actual tool-to-agent invocation need investigation/tests. |
| `tool-runner.js`, `modern/src/tools.ts` | Actual public tool handler routes and UI for curated tools; Tool Creator client stores specs in localStorage. | Never report a tool as run without result. Confirm billing/entitlement and user isolation; client-local saved tool specs are not durable cross-device storage. |
| `modern/src/browser.ts`, `local-bridge/` | Browser pane/bridge source exists. | iframe is not general Chromium; hardware navigation/security tests needed. |
| `services/aethex-image-engine/` | A separate self-hosted image service source is packaged. | Actual GPU inference, license checks, deployment and image-generation output not established. |

## Earlier owner-supplied test claims (removed)
A previous version of this file repeated build/test results supplied by the owner from another machine. They could not be reproduced from this package, so they were removed. Only results you re-run yourself (`npm test`, `npm run qa:netlify-clean`) count.

## Significant gaps that earlier 'complete' percentages mask
1. No real stable Git baseline/remote target confirmed in Copilot's folder; no deployment commit ↔ site ↔ rollback mapping.
2. No live Netlify+Supabase account/memory migration, user isolation, backup/restore, OAuth or payment evidence.
3. Actual model weights/own inference service, training/evaluation and independent fallback are not verified.
4. No integrated verified AI goal -> native tool/connector action -> result artifact -> verification feedback loop established by inspected `ai.js`.
5. Teach Aethex PDF/DOCX/book/audio/image ingestion, parse/citation/version/index/review/evaluation only partly scaffolded; no actual full knowledge corpus evidence.
6. Durable project/chat sync and server-owned Tool Creator/user assets not proven.
7. Windows/Android/iOS distributables and device tests are independent requirements; web code does not prove them.

**Do not automatically migrate all old owner data into public memory; do not copy private chat transcripts or Council data.**
