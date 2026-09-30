# AethexFlow requirement matrix

Status is based on this repository and local tests only. It is not evidence of a
live Netlify, Supabase, provider, or production deployment.

| Requirement | Code locations | Observed behavior / evidence | Gap | Priority |
|---|---|---|---|---|
| Memory status fails closed when configuration is missing | `netlify/functions/memory.mjs`, `tests/memory.test.mjs` | Status returns `configured:false`; ordinary requests return 503 rather than using browser storage. Existing regression test passes. | Live deployment and real Supabase isolation are unverified. | P0 |
| Approved TXT validation and extraction | `netlify/functions/_knowledge-ingest.mjs`, `tests/knowledge-ingest.test.mjs` | UTF-8 TXT only; MIME/extension, byte-size, NUL and empty-content checks; normalized text extraction. | No persistent ingestion job or upload UI yet. | P1 |
| Source hash and deterministic citations | `netlify/functions/_knowledge-ingest.mjs` | SHA-256 of source bytes; deterministic chunk IDs and character-range citations include filename/hash/chunk index. | Citations are character ranges, not page/section citations because TXT has no page model. | P1 |
| Candidate review boundary | `_knowledge-ingest.mjs`, `netlify/functions/knowledge.mjs`, `_knowledge-core.mjs` | New durable documents and chunks are explicitly `candidate`; authenticated review supports approve/reject/archive; retrieval excludes non-trusted records. | Live Supabase/RLS review behavior is unverified. | P1 |
| Scoped retrieval | `netlify/functions/knowledge.mjs`, `_knowledge-core.mjs`, `netlify/functions/_memory-core.mjs` | Durable retrieval filters trusted status, actor ownership, scope, project, visibility and current chunk version before ranking; existing memory retrieval remains server-side and scoped. | Supabase query/index performance and live cross-tenant isolation are unverified. | P1 |
| Durable knowledge lifecycle | `supabase/migrations/20260917_durable_knowledge.sql`, `netlify/functions/knowledge.mjs`, `_knowledge-core.mjs` | Server-authorized TXT ingest persists encrypted document/chunk payloads, candidate rows, version snapshots, deterministic source identity, review approve/reject/archive, optimistic reindex and permanent delete; retrieval is trusted-only and scope/project filtered. Mocked lifecycle tests cover tenant/project isolation, stale writes, deletion propagation, status exclusion, integrity failure and unauthenticated boundaries. | Supabase/RLS and staging integration are not live-verified. The Owner Training Studio is wired to the separate legacy `/api/owner-training` Netlify Blobs store; it is not a UI for `/api/knowledge` and must not be described as durable-knowledge completion. | P1 |
| Owner Training Studio durable TXT workflow | `modern/src/owner.ts`, `netlify/functions/knowledge.mjs`, `tests/owner-training-studio.test.mjs` | Authenticated owner UI uploads real TXT multipart requests, lists durable records, shows candidate/trusted status, supports approve/reject/archive, duplicate/no-op messaging, trusted search, version history, reindex, and permanent deletion. Legacy Training remains a separate `/api/owner-training` tab; PDF remains disabled. | Live Supabase/RLS and deployed browser verification are not performed; project scope is server-filtered and server authorization remains authoritative. | P1 |
| PDF ingestion | `netlify/functions/_knowledge-ingest.mjs`, tests | Explicitly rejected with a clear blocked error. | No reviewed PDF parser/page-citation dependency exists in this repository. | P1 blocker |
| Real staging/live verification | `docs/DELIVERY-PHASES-AND-TEST-GATES.md` | Not performed; no credentials or production changes used. | Requires owner-authorized staging Supabase/Netlify setup and test fixtures. | P0 blocker |

## Next executable blocker

Run the staged Supabase migration and owner-authorized integration test with
explicit staging credentials, then add and verify a dedicated durable-knowledge
owner review/upload UI (the current Owner Training Studio remains legacy-only).
Only then evaluate a reviewed PDF parser
with page citations; until that work exists PDF must remain blocked.
