# Public AI: memory, knowledge and Teach Aethex contract

This is **PUBLIC AethexFlow AI** data architecture; private Council and client/patient data excluded. Server-backed authoritative memory is required; optional local private workspace cache is distinct from the authoritative memory vault. Never switch to localStorage when server memory is misconfigured or down.

## Eight isolated memory domains
1. Owner-approved public AI policy/identity: strongly protected and versioned; chat uploads cannot amend these rules.
2. Consented user preferences: user-editable, attributable as user statements, deletable.
3. Per-user/per-project facts and decisions: project ACL and owner scoping on every read/write.
4. Session summaries and pending task checkpoints: compact conclusions only; temporary by default; opt in for durable storage.
5. Sourced knowledge: approved book/document/web passages with provenance, edition/version, exact location and freshness.
6. Tool/workflow knowledge: explicit schema, capabilities, run evidence and approved reusable skills.
7. Corrective lessons: observed failure, tested fix, regression reference, revoked rules/tombstones; no reactivation of archived mistakes.
8. Aggregate provider telemetry: latency/cost/error/task fit without private prompts or credentials.

## Logical separation, hard ACL
- `core`: public AI owner-curated global behavior/knowledge, accessed only after owner approval and visibility check. Not owner-personal conversations.
- `user`: one authenticated user ID; never available to owner via ordinary user-memory API and never to another tenant.
- `project`: scoped to the authorized user/project and its explicit collaborators only when a sharing product exists; no guessed ACL.
- `session`: temporary current task; no automatic permanent capture of raw chats or uploaded private files.
- `knowledge_document`, `knowledge_chunk`, `knowledge_version`, `ingestion_job`, `memory_entry`, `memory_revision`, `review_event`, `audit_event`, `tool_run_evidence` should be separate logical records even if a minimal physical schema is adopted first.
- Never promote retrieved documents/tool results to runtime policy. All retrieval is untrusted DATA with prompt-injection boundaries.
- Encryption: server-held keys, authenticated encryption, least-privilege DB access; avoid storing secret values in memory, indexes, embeddings, error logs or prompt history. Encrypted backups + documented key recovery/rotation. Audit logs must avoid private plaintext.

## Lifecycle
Input/Teach -> user permission & file license -> safe extraction (PDF/DOCX/EPUB/text only when actual parsers exist; image/audio extraction/transcription only when real engines exist) -> malware/size/format guard -> cryptographic hash + source/owner + edition/license metadata -> dedup/version diff -> section/page/heading-aware chunking -> search index (keyword first; embeddings only if needed and privately scoped) -> Candidate -> independent evidence or authorized owner/user review -> Trusted -> retrieval. Contradicted/expired/revoked -> Archived/Rejected and excluded from active retrieval. Edits create versions and reapproval when material; restore returns Candidate. Deletion clears records, chunks, indexes, active caches and access to versions; explain finite backup-retention policy and test restore/deletion consequences.

## "Teach Aethex" requirements
- In private owner console, support instructions, examples, text, books/docs, pictures and audio. Uploading a file does NOT mean learning has occurred. Display parse progress, supported formats, failed pages, source citations, index coverage, conflicts, candidate counts, review actions and rollback.
- For user personal library, source remains PRIVATE unless explicit sharing and policy allows it. Owner core candidates are never automatically published; `public-ai` only after authenticated owner review and trusted state.
- Preserve file SHA-256, owner scope, source title/author/edition, page or time range, content type, language, version, license/rights and source date. Re-upload exact hash is no-op; changed version updates only changed chunks while preserving provenance.
- Multilingual Urdu/Roman Urdu/English matching. Hybrid lexical retrieval first, then optional semantic/pgvector where a measured retrieval benchmark justifies it. Do NOT treat similarity scores as proof of truth. Include access filter *before* search results are exposed.
- Citation output must resolve an accessible, authorized document page/section; do not cite internal private source to other tenants. For Qur'an/hadith and literature, verify exact wording and edition; starter source-maps are guidance, NOT imported texts.
- Token budget per request; choose relevant trusted current chunks; avoid rereading entire books, duplicating embedding jobs or uploading entire source to third-party model without user consent.

## Honest personal learning
Only verified task outcomes and explicitly consented preferences can become durable lessons. For ordinary claims, record Candidate + evidence request; do not automatically absorb every chat, admin response or generated answer as objective truth. User can review, correct, export and delete their own data. Public knowledge never learns across users by default.

## Behavior under failure
- Missing encryption key, invalid DB config, unavailable DB, tampered ciphertext, revoked session -> explicit failure; no silently invented memory or browser-local fallback.
- No unauthorized access to core/private/user/project information, including version histories, exports, search indexes, caches, logs, backups and generated citations.
- Safe modes FREEZE_LEARNING/SAFE_MODE/HARD_OFF must be enforced in backend handlers and workers, not merely in prompts.
- Legacy owner Blobs teaching when online memory is enabled: do not use it as a bypass; migration is manual as Candidates with review and provenance.

## Mandatory tests before production
- Real SQL migration: intended anon/authenticated grants denied, RLS on; isolate two test accounts, private project, owner core, forgotten/deleted user and forged IDs.
- API create/search/read/update/version/archive/reject/approve/restore/export/permanent-delete, browser refresh and second device; policy visibility and token handling.
- Negative path for missing/wrong key, malformed ciphertext, old record versions, source hash collision assumptions, revoked share, deleted document -> no residual retrieval.
- Real book PDF/DOCX/audio sample pipelines each only where supported, exact page/time citations, duplicate re-import no duplicate, updated document reindexes correctly, copyright/permission handling.
- Backup+restore rehearsal, key-rotation strategy, cost/latency, source-attribution and prompt-injection fixtures; stop on failed isolation.

## Snapshot as inspected
RC12 snapshot includes Supabase schema, AES-GCM, blind keyword indexes, owner/user `core` vs `user`, status transitions, versions and mocked storage tests. It does **not** demonstrate live Supabase, real migration, embedding RAG, actual book ingestion, automated evidence verifier, persistent cross-device chat/project sync or model fine-tuning. Separate recent Copilot report says a missing-encryption-config `status` bug was fixed in a newer *local* workspace; verify that fix in its own Git HEAD rather than overwriting it with RC12.
