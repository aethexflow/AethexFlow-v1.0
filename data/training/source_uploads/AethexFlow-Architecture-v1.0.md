# AethexFlow AI — Architecture & Delivery Blueprint v1.0

Research date: 24 September 2026 • Owner: Sherry / Shehroz

**Status: research-backed design with limited source inspection. Not an implemented, load-tested or production-certified system.** “Must” below specifies the target, not a claim about the current application. Numerical product limits and acceptance targets are initial design decisions to validate, unless explicitly attributed to a source.

## 1. Sherry ke liye seedha plan

Hum existing AethexFlow ko inspect karke useful parts reuse karenge. Website aur gateway Netlify par; identity, database, files aur knowledge Supabase par; AI approved provider se. User apna AI banayega, files dega aur allowed tools use karega. Core permissions backend control karega. Updates owner Release Center se review, stage, publish aur recover honge.

Tum account ownership, secure credentials entry, external account approvals, real-work evaluation aur production release approval sambhaloge. Main code, migrations, tests, deployment scripts, evidence aur bug fixes sambhalunga. Gemini architecture/cost assumptions review karega; Claude implementation/security review. Reviews ko results samajh kar nahi, reproduce-able findings samajh kar handle karenge.

**Free pilot aur organization-quality paid public service alag milestones hain.** Free tiers ka uptime, quota aur recovery budget limited ho sakta hai. Koi “unlimited free”, “zero maintenance” ya “100% safe AI” claim nahi.

## 2. Goals, boundaries and release scope

### Product goal

Let an authenticated user create an assistant by choosing purpose, instructions, knowledge and allowed capabilities. Deliver useful answers and finished artifacts through a simple interface. A custom assistant is a versioned configuration, not newly trained model weights.

### Non-negotiable boundaries

- AethexFlow AI is public/commercial. Aethex Council remains a separate repository, identity, data store, credentials, backups and deployment.
- Provider, tool and embedding calls originate from controlled backend adapters. No provider credentials or deployment tokens in browser bundles.
- An assistant can request an action; only the authorization and execution layer can permit it.
- A user cannot weaken platform restrictions through prompts, saved configuration, uploads or API requests.
- No arbitrary customer code execution inside the application Functions runtime.
- No silent fallback to a provider with different data-handling permissions or an unapproved paid route.

### Deliverable sequence

| Milestone | Included |
|---|---|
| Local/preview engineering check | Reproducible build, mock provider, no production credentials |
| Staging vertical slice | Login, create AI, upload TXT, sourced answer, blocked unauthorized tool call |
| Private pilot | Text PDF/Markdown ingestion, versioning, controls, tested restore, update notification |
| Public beta | Abuse controls, production email, vetted sharing, support path, quotas, release operations |
| Paid release | Verified billing lifecycle, reconciliation, appropriate backup/availability plan |
| Later capability releases | Voice, images, larger document jobs, write connectors, tool marketplace, sandboxed execution |

Preserve existing public tools only after their current behavior is checked. Do not quietly delete functionality merely because it is outside the first new milestone.

## 3. What was actually inspected

Archive: `AethexFlow-FINAL-OWNER-CONTROL-RC7-2026-09-23.zip`.

SHA-256: `dc704e215d8a2303a33fd030713e3ab24dca1d4fb9c3a2b8f55605eae575b007`.

Inspection: ZIP inventory, build configuration, package manifests and selected account, streaming and updater modules. The archive contains 531 entries. No scripts from it were executed; no live service, database or external repository was modified. This archive is a known candidate baseline, not proof that it matches the current live site or latest Git HEAD.

| Evidence | Architectural implication |
|---|---|
| Root `package.json` and `netlify.toml`: TypeScript compilation, scripts/tests, `dist` publication, Netlify Functions | Retain current frontend initially; do not impose React/Next.js migration |
| Filename says RC7; root package/update manifest still identify RC6 | Generate all release identifiers from one manifest; reject inconsistency |
| `_account-store.mjs`: account persistence uses Netlify Blobs | Supabase Auth is a migration, not a setting already completed |
| `account-auth.mjs`: custom session/password/OAuth code | Inventory identity and account linking before changing auth |
| `ai-stream.mjs`: direct OpenAI endpoint and hard-coded fallback model | Replace scattered provider calls with a shared adapter; do not infer this model is valid |
| Owner updater handles snapshots, path checks and Git writes | Existing code is reusable evidence, not an approved release pipeline |
| Update worker line 6 returns success when URL is unavailable | Release health must fail closed on missing configuration |
| Update worker line 7 treats matching `release.json` commit as healthy | Require app/API/auth/data smoke tests as well as build identity |
| SQL migrations and memory/knowledge/automation modules exist | Inspect schemas, encryption and isolation before reusing data |

The old README reports prior test passes. Those claims were not rerun here and are not counted as present verification. Existing private/owner memory must be classified before any migration; nothing becomes public knowledge by default.

## 4. Architecture decision record

| Decision | Selection and reason | Reconsider when |
|---|---|---|
| Hosting | Existing Netlify hosting; frontend and Functions deploy together | Measured runtime/cost limit blocks requirements |
| Frontend | Retain modular TypeScript SPA; improve screen components incrementally | A measured maintainability issue justifies a framework change |
| Identity | Supabase Auth as target single identity authority | Source audit shows migration cost/risk warrants a temporary legacy adapter |
| Data | Supabase Postgres + private Storage + pgvector | Capacity measurements justify partitioning or an additional service |
| AI | Provider-neutral adapter; Groq is a pilot candidate, not a promised winner | Evaluation or privacy requirements favor another approved provider |
| Gateway | Shared application modules in Netlify Functions | Multiple applications require a dedicated gateway service |
| Jobs | Postgres durable job ledger/queue + bounded background workers | Runtime, throughput or specialized compute exceeds this design |
| Cache | Postgres exact cache initially | Measured database contention justifies Redis |
| Releases | Git history + immutable deployments + database compatibility contracts | Native desktop/mobile clients are actually introduced |

Do not introduce Cloudflare, Pinecone, Redis, Kubernetes, a standalone LiteLLM server or a new frontend framework just to match a diagram. Supabase is a managed Postgres platform, not a promise of zero-idle database billing. [S4,S5]

Netlify's own AI Gateway is optional: it can simplify account/key handling but spends hosting credits and has a supported model catalog. Direct provider mode and managed-gateway mode must be explicit configuration, not ambient SDK environment-variable surprises. [S17]

## 5. System topology and trust boundaries

```mermaid
flowchart TD
  U["Browser / mobile web"] --> W["Netlify frontend"]
  W --> G["Application API gateway"]
  G --> A["Supabase Auth"]
  G --> D["Postgres: RLS, jobs, usage"]
  G --> P["Policy and orchestration"]
  P --> M["Approved model and embedding adapters"]
  P --> T["Authorized tool executor"]
  P --> K["Permission-filtered knowledge"]
  K --> D
  K --> S["Private Storage"]
  D --> J["Bounded job worker"]
  J --> P
  C["Protected release workflow"] --> W
  C --> G
```

Browser inputs, model output, retrieved documents and external connector responses are untrusted. Auth is necessary but not sufficient: every resource lookup checks workspace and object access. Workers use the same policy code as request handlers. Deployment credentials belong to a separate control plane and never to the AI runtime.

“Everything through the gateway” means all authorization and execution decisions. Auth service traffic and short-lived, narrowly scoped storage upload/download URLs are controlled exceptions for data transport. Raw uploads remain quarantined until validation; no model/tool receives them before approval.

## 6. Product UX and access model

Main navigation: Chat, My AIs, Knowledge, Settings. Owner console is separately authorized. A hidden URL is not a security boundary.

Create wizard: purpose → instructions/knowledge → allowed capabilities → test → save. An optional AI-assisted instruction draft is visibly editable; saving a draft cannot change core policy. Show knowledge states: uploading, processing, ready, failed, deleting. Show clear unavailable features, not dead buttons.

Use red/white light and red/black dark themes, compact controls, keyboard access, sufficient contrast, screen-reader labels and responsive layouts. Advanced controls live in Settings. General users see outcomes and understandable errors rather than model orchestration logs.

| Role | Scope |
|---|---|
| Platform owner | Platform configuration, releases, provider approval, emergency controls |
| Workspace owner | Members, assistants, knowledge and budget inside own workspace |
| Editor | Create/edit permitted assistants and knowledge |
| Member | Use explicitly shared assistants; own conversations |
| Visitor | Only enabled public surfaces; no private workspace access |

Initial accounts each receive a private workspace. Team invitation UX comes after isolation tests. Platform operations do not imply routine access to customers' chat content. Any later support access must be time-bound, consented where appropriate, and audited.

## 7. Identity, sessions and migration

Target one Supabase Auth authority, not simultaneous independent login systems. The current custom account store remains authoritative until a staged cutover passes.

Use a same-origin backend-for-frontend session: server completes auth flows, stores provider refresh credentials encrypted server-side, and issues an opaque random session cookie with Secure, HttpOnly and SameSite=Lax attributes. Store only a hash of the opaque session identifier. Rotate sessions after login/privilege changes, serialize refreshes per session and revoke on logout. Validate CSRF token and Origin on mutations. Reject unapproved callback destinations.

User-scoped database calls run with the verified user's access token so RLS remains effective. Administrative operations use narrowly reviewed privileged paths; do not run every user query with a service-role key. Membership/role decisions use server-controlled records, not editable profile metadata. [S6]

Owner access requires MFA and recent reauthentication for release promotion, credential changes and destructive actions. Use supported MFA; do not make a beta authentication feature a launch dependency.

Migration procedure:

1. Inventory legacy account IDs, email verification state, OAuth bindings, password hash formats and dependent records.
2. Make a secure export and establish a tested restore point.
3. Create a legacy-ID → new-auth-ID mapping in staging. Prevent ambiguous email-based auto-linking.
4. Migrate identities using supported procedures; if hashes cannot be imported, use verified reset/invitation, not plaintext passwords.
5. Copy authorized business data with explicit owner mappings; test existing and new accounts.
6. Short cutover window: stop legacy writes, reconcile counts, activate the new authority and revoke old sessions.
7. Keep rollback conditions documented; no unsynchronized dual writes.

Production email requires custom SMTP and verified domain DNS. Configure SPF/DKIM and an appropriate DMARC policy; test registration, recovery and invitations with external inboxes. Supabase's default sender is restricted and is not a public production email solution. [S7]

## 8. Data model and invariants

All timestamps UTC; UUID identifiers; paginated list endpoints. Tenant tables carry `workspace_id`; composite foreign keys must prevent cross-workspace references, not merely rely on client-supplied IDs.

| Entity | Important fields / invariant |
|---|---|
| profiles | auth user ID, display settings; no user-editable privilege fields |
| workspaces / memberships | workspace, user, role, status; unique membership |
| sessions | hashed session ID, user, expiry, revocation, encrypted refresh credential |
| assistants | workspace, owner, draft version, published version, archive state |
| assistant_versions | immutable instructions, capability IDs, routing profile, content hash |
| conversations / messages | workspace, owner, pinned assistant version, sequence, status |
| documents / document_versions | workspace, file hash, object key, status, parser/embedding version |
| chunks | document version, page/section/offset, text, embedding, tenant ownership |
| assistant_documents | authorized assistant-to-knowledge binding |
| provider_registry | endpoint identifier, capability flags, data rules, health, approval state |
| connector_grants | workspace/user credential reference, scopes, revocation |
| tool_runs / approvals | run ID, canonical argument hash, permission decision, approval expiry |
| runs / jobs | state, lease, attempt count, cancellation, checkpoint, actor, version pins |
| usage_ledger | reservation, settlement, provider usage, idempotency key |
| plans / subscriptions / webhook_events | entitlement state; unique provider event ID |
| policy_versions | immutable versioned core restrictions; server-published only |
| releases / rollout_rules | artifact identity, schema range, channel, status, approval |
| audit_events | actor/action/resource/outcome/request ID, redacted metadata |
| cache_entries | isolated key, expiry, exact response, authorization/version scope |

RLS must protect exposed tables and storage. Explicit grants are also required; new-table exposure behavior is changing, so migrations must specify both privileges and policies. Views use invoker security where appropriate. Restrict definer functions and set their search path; never use definer mode just to silence a permission error. [S6,S18]

Keep jobs, sessions, deployment controls and secrets out of client-accessible schemas. Audit records are append-only for application roles, not claimed immutable against database administrators. Retention/partitioning keeps audit growth bounded.

## 9. Request lifecycle and contracts

1. Assign request ID; enforce byte limits; validate schema.
2. Verify session and current membership; reject suspended/revoked actors.
3. Resolve assistant version and accessible documents from server records.
4. Check policy, allowed provider/data destination, quota and concurrent run limit.
5. Atomically reserve the maximum permitted cost/tokens for this request.
6. Execute deterministic task or permission-filtered retrieval; build bounded context.
7. Call only the selected adapter with timeouts and output cap.
8. For tools: validate schema → reauthorize → obtain required approval → execute.
9. Check output, persist result and settle actual usage. Mark unknown spend conservatively after ambiguous failures.
10. Return completed, blocked, cancelled or retryable failure with user-friendly code.

No browser-supplied system policy, membership, cost estimate or approval flag is authoritative. An idempotency key is scoped to actor and endpoint; same key with different payload returns conflict.

| API family | Contract |
|---|---|
| `/api/v1/auth/*` | login/callback/logout/session; no tokens in logs |
| `/api/v1/assistants` | create/list; item update uses version or ETag precondition |
| `/api/v1/assistants/:id/publish` | validate immutable configuration before publication |
| `/api/v1/conversations` | authorized conversation create/list |
| `/api/v1/runs` | create run; sync result or 202 with run ID |
| `/api/v1/runs/:id` | status/cursor results; owner-authorized cancellation |
| `/api/v1/uploads/init` and `/complete` | grant narrow upload capability; validate object before ingestion |
| `/api/v1/documents/:id` | inspect/delete/reindex using current permissions |
| `/api/v1/approvals/:id/decision` | one-time approval bound to action hash and actor |
| `/api/v1/usage` | sanitized usage and remaining allowance |
| `/api/v1/release` | safe compatibility/update metadata only |
| `/api/v1/owner/releases/*` | step-up auth; request approved workflow, not shell execution |
| `/api/v1/webhooks/billing` | signature verification and idempotent event ingestion |

Standard error: `{error:{code,message,retryable},requestId}`. Use 401/403, 409, 413, 429 with Retry-After where appropriate, and 503 for unavailable dependencies. A compatibility adapter keeps necessary existing `/api/*` routes during migration, applying exactly the same controls.

## 10. AI routing, knowledge and evaluation

The visible assistant name can be AethexFlow AI. Provider/model provenance remains available in details; do not claim our own trained foundation model.

Choose provider/model after testing Urdu/Roman Urdu, grounding, instruction following, latency and tool schemas. Current catalog and account permissions must be checked at integration time. Groq is a candidate; no model slug is hard-coded into this architecture. Structured-output support varies by model; server validation is always required. [S9,S10]

Routing starts simple: deterministic operations → selected default model. Optional complex-task route only after evaluation shows benefit. Do not call a classifier model on every message. Reserve cost for any allowed retry/fallback; never route to a cheaper model silently if it fails the quality threshold.

Ingestion: upload to quarantine → validate → extract text → normalize without destroying meaningful formatting → chunk → embed → store → publish document version. Start TXT/Markdown; add text PDFs with parser limits. Scanned PDFs/OCR, archives and large media are visibly unsupported until separately implemented.

Initial design caps: 10 MiB/file, 100 PDF pages, 50 documents/workspace, 200k extracted characters/document; configurable downward for pilot quotas. Reject compressed bombs, malformed/encrypted PDFs and active content. Do not render user HTML unsanitized. Hash-based deduplication is workspace-local to avoid revealing another user's files.

Retrieval: filter by workspace and effective document ACL first, then combine lexical and vector search and deduplicate results. Begin with 500–800-token chunks, modest overlap and 4–6 retrieved passages; tune against fixtures. These are starting values, not universal optima. HNSW is a future index decision based on corpus size/recall, not mandatory on day one. [S5]

Embeddings are a separate model capability with a separate compute/cost budget. Select a multilingual model after Urdu and English retrieval tests; do not assume a chat provider supplies embeddings. Store model ID, version and dimension; re-embed on incompatible changes. Browser-side embeddings are optional acceleration, never trusted ingestion authority. If only lexical search is enabled initially, label it honestly rather than advertising semantic search.

Citations resolve only to retrieved document versions and accessible page/section references. Check reference IDs mechanically. For unsupported answers, admit missing evidence. A correct reference pointer alone does not prove the answer faithfully represents its source.

## 11. Locked policy and tool execution

Effective permission is the intersection of platform policy, workspace policy, user grant, assistant capability and action-specific approval. A deny overrides an allow. User text and model instructions cannot widen this intersection.

Core configuration has immutable version history. Only an authenticated owner release/config workflow can publish a new policy; normal assistants cannot edit it. Secrets are never embedded in prompts, even if system prompts are meant to be hidden.

Tool registry contract: ID/version, purpose, argument schema, result schema, read/write classification, required scopes, allowed destinations, timeout, maximum result size, data classes, approval rule, idempotency behavior and approved credential reference.

Approvals bind actor + tool version + canonical arguments hash + target + expiry. Changed arguments require a new approval. Recheck permissions at execution time to handle revocation after planning. Read-only tools are the pilot default; sending, publishing, buying and deleting remain disabled until this path is tested.

SSRF controls: no arbitrary URLs in v1 connectors; fixed provider origins and approved destinations. For later URL tools validate DNS/IP/redirects at every hop, block internal/link-local/metadata ranges, cap responses, and send no ambient credentials. Code-level restrictions are not equivalent to a full network egress firewall; stronger isolation is required before untrusted extensions.

Content checks cover text and extracted supported file content. Unknown modality or failed scanning must not be silently accepted. Prompt injection remains possible: treat retrieved instructions as data and make permissions independent of model obedience. No filter guarantees zero harmful output.

Strict output mode buffers model output until checks pass, while showing progress status. Optional reviewed streaming checks completed segments before emission but has residual cross-segment risk; full-response checking cannot retract already displayed tokens. Ship strict mode first if pre-release output checking is a core requirement.

## 12. Durable jobs and runtime limits

Modern Netlify Web API streaming functions currently document a 60-second execution window and 20 MB response cap. Legacy Lambda-compatible streaming documentation lists 10 seconds. Use modern handlers and test the deployed route; do not apply a generic timeout to both. [S1,S2]

Reserve an application deadline below the platform limit (initially 45 seconds including checks/persistence). Long workflows return 202 and a durable run ID. Background functions have a 15-minute limit and automatic retries; they do not stream to the caller. Availability differs for legacy account plans, so verify the actual Netlify plan before enabling workers. [S3,S4]

Use Postgres durable jobs/PGMQ, with job creation and enqueue in the same transaction. Supabase offers a Postgres-backed queue; this does not eliminate duplicate execution risks at external services. [S8]

State machine: queued → claimed → running → awaiting approval / completed / retry scheduled / failed / cancelled. Claim atomically, keep a renewable lease and checkpoint. Reclaim expired leases safely. Use `FOR UPDATE SKIP LOCKED` or the queue's visibility mechanism; do not build distributed locking in process memory.

Background endpoint requires signed internal invocation, timestamp and unique nonce. It consumes a server-stored job, not caller-supplied privileged instructions. A short scheduled dispatcher recovers missed triggers, dispatches a bounded batch and exits. Do not sleep inside functions for several minutes waiting for a deploy.

External writes use provider idempotency support where possible. Otherwise record an intent, reconcile ambiguous outcomes and stop for review; never promise general exactly-once execution. Cancellation is cooperative and cannot reverse an already completed external action.

## 13. Cost control and caching

Admission control uses atomic per-workspace reservations, per-user concurrency and a global provider budget. Concurrent requests cannot all spend the same allowance. Track input, output, embeddings, moderation, retries and file jobs separately.

Pilot defaults to one active generation/user, short output caps, bounded history and a maximum three tool steps. Exact values become owner configuration with safe bounds; clients cannot override them.

Exact cache key includes workspace/user scope, assistant version, policy version, model/parameters, prompt, history hash, document versions and connector freshness. Reauthorize before returning cached data. Exclude secrets, live personal data and side effects. Semantic cache remains disabled until task-specific false-match tests pass.

Planning formula:

`monthly cost = hosting/base plans + request/compute usage + input/output tokens + embeddings/moderation + storage/egress + email + backups + payment fees`

Sensitivity scenario, not measured savings: 100 users × 10 requests/day × 30 days = 30,000 requests. If measured eligible cache/direct-code bypass is 20%, 24,000 generation requests remain. At 2,000 input and 500 output tokens each: 48M input and 12M output tokens, before retries or other services. Multiply by the chosen model's current rates; do not turn a free quota into a scale promise.

Netlify credit plans meter more than inference; Supabase has plan/compute/storage considerations; Groq free quotas are rate-limited. The owner's actual plans and budget are not inspected. Public paid service capacity must be calculated after a representative pilot. [S4,S11,S12]

## 14. Release & Update Center

Goal: launcher-like confidence without making web users download ZIPs. Use one canonical product/repository and immutable version identifiers. Keep historical RC files archived; they do not define future version truth.

Version: SemVer product version + exact Git SHA + Netlify deploy ID + API version + schema range + policy version + feature configuration revision. Never infer version from a filename.

Release states: draft → building → verified staging → approved → publishing → observing → stable; failure transitions to blocked or rolled back. State changes are durable and authorized. Only one production promotion runs at a time.

### Release manifest contract

```json
{
  "product": "aethexflow-ai",
  "version": "1.0.0",
  "commit": "<immutable-git-sha>",
  "deployId": "<verified-netlify-deploy-id>",
  "channel": "stable",
  "apiVersion": "v1",
  "minClientVersion": "1.0.0",
  "schemaMin": 1,
  "schemaMax": 2,
  "policyVersion": "policy-1",
  "artifactSha256": "<sha256>",
  "publishedAt": "<UTC timestamp>"
}
```

Illustrative contract only; placeholders are not valid releases. Add checksums/signature metadata for downloaded source or native artifacts. SHA-256 proves content integrity, not who published it. Sign release manifests/artifact digests with a protected CI key; pin verification keys and plan rotation. Browser updates rely on HTTPS, approved deployment and CSP, not arbitrary downloaded JavaScript execution.

### Three distinct channels

- Internal/staging: separate site and database; synthetic/test data only.
- Beta: invitation-controlled preview, clearly labelled, no production secrets in untrusted PR builds.
- Stable: production site with explicitly approved capabilities.

Native percentage traffic splitting is not assumed. Initial gradual rollout is **server-enforced feature flags** in one backward-compatible production build: internal users → pilot cohort → 10% → 50% → 100%, with stable workspace bucketing. A new entire application build is staged and promoted atomically; a true binary canary would require additional routing and is not promised here.

### Browser update behavior

- Check sanitized release metadata at app start, tab focus and a slow interval; use ETag/no-cache.
- Show release notes and “Update available”; preserve draft/attachment references before reload.
- Compatible active runs may finish. Save state before applying an incompatible update.
- Block new unsafe actions from obsolete clients while still allowing export/draft recovery.
- Send client version on API requests. Backend enforces compatibility; UI checks alone are insufficient.
- Retain previous content-hashed assets for the supported overlap window (initial target seven days), or handle stale chunk failures with safe recovery.
- Do not introduce a service worker until cache/version behavior is tested. If added later, never cache authenticated API responses globally and do not force `skipWaiting` during unsaved work.

Netlify can republish a retained previous atomic deploy; auto-publishing can overwrite a rollback unless locked. That capability does not restore database contents or external provider state. [S13]

## 15. Release pipeline and rollback

1. Branch/PR: lint, typecheck, schema/unit/contract tests, secret scan, dependency review.
2. Build reproducibly with pinned runtime/dependencies; derive manifest from Git/build metadata.
3. Staging migration: additive changes first, existing data preserved; record migration checksum.
4. Deploy candidate: verify exact artifact, version and expected environment bindings.
5. Run real auth/upload/retrieval/privacy/update smoke tests; execute evaluation fixtures.
6. Gemini/Claude review packet references the same SHA and reports findings with reproduction.
7. Owner approves that exact candidate. Any code/artifact change invalidates approval.
8. Production backup/recovery point and schema compatibility check; controlled additive migration.
9. Publish verified candidate; run production synthetic smoke checks; enable approved feature cohort.
10. Observe defined metrics, expand cohort only after gates; archive evidence.

For separate staging/production site configuration, code must remain identical but environment-bound builds may differ. Rebuild from the same approved SHA and locked dependencies, inspect the production candidate and approve its digest before promotion. Do not claim byte-for-byte artifact promotion when the process actually rebuilds it.

GitHub environment approval availability depends on repository visibility and subscription. Verify the owner's private-repository plan; if unavailable, use protected production publishing with owner sign-off and restricted deploy credentials. Do not weaken the gate to pretend a free feature exists. [S14]

Rollback sequence: stop rollout/jobs at safe boundaries → disable affected feature → lock automatic publish → check previous release/schema compatibility → republish compatible artifact → verify health and real read/write smoke → reconcile outstanding jobs/usage → record incident. Prefer disabling a feature to broad data restoration.

Database migrations follow expand → backfill → validate → switch → delayed contract. Previous supported code must operate during overlap. Destructive migrations are separate approved releases. Restore is last resort and may lose writes after the recovery point; reconcile billing events and storage manifests afterward.

### Existing updater migration

Disable direct production ZIP installation until hardened. Preserve useful validation tests. New updater selects approved build artifacts and requests a release workflow. It does not keep a broad Git write token in the normal AI runtime. If an emergency ZIP import remains, treat it as an untrusted candidate: bounded extraction, secret scan, signature verification, staged build/tests, explicit approval and immutable artifact pinning.

Missing URL, failed health dependency, unverified deploy, or mismatched schema means BLOCKED—not success. Matching `release.json` is necessary identity evidence, not sufficient health evidence.

## 16. Owner configuration and credentials

Owner sections: Overview, Users/Workspaces, AI Providers, Tools, Policy, Knowledge Processing, Usage, Billing, Releases, Backups and Audit.

Typed configuration fields have validation, bounds, permissions and version history. Save → validate → preview impact → activate. Distinguish runtime settings from changes requiring deployment. Do not expose arbitrary SQL, executable scripts or environment-variable editing as general settings.

| Secret class | Location/access |
|---|---|
| Provider API key | Environment-scoped backend secret; adapter-only access |
| Auth/data privileged key | Administrative module only; never frontend |
| User connector credential | Encrypted per grant; key version and rotation procedure |
| SMTP credential | Auth provider configuration; not chat runtime |
| Billing webhook secret | Billing handler only |
| Deployment/repository credential | Protected CI/control plane; absent from AI functions |
| Backup encryption key | Separate secure owner recovery store |

Global kill switches: model generation, external tool writes, new registrations, uploads and rollout promotion. A disabled capability cannot be restored by fallback routing.

## 17. Sharing, billing and commercial boundaries

Private is default. A shared assistant does not automatically share its owner's conversations, files or connector grants. Publication binds a specifically approved knowledge set; viewers use their own conversations and permitted credentials. Revocation invalidates share access and caches. Do not ship anonymous public use before abuse/quota tests.

Paid functionality uses existing Lemon Squeezy only after account/product eligibility and setup are verified. Server verifies webhook signature against raw body, stores unique event ID, updates entitlements transactionally and reconciles with provider state after missed/out-of-order delivery. Checkout success URLs never grant access. [S15]

Entitlements define credits/capabilities separately from owner roles. Cancellation, refunds, failed payment, renewal and grace periods each have explicit tests. Billing remains disabled in the private pilot; no live charges are initiated as part of architecture work.

## 18. Observability, privacy and incident response

Correlate request, run, workspace, model, deployment and policy versions. Track latency, provider failures, quota denials, queue age, document failure rate, auth errors and rollback status. Avoid prompt bodies, provider keys, cookies and full uploaded text in operational logs.

Initial retention proposal: diagnostic metadata 14 days, security/release audit 90 days, failed-job metadata 7 days. Conversation retention is user-facing configuration; temporary mode uses bounded transient processing and clearly explains any provider-side retention. Validate legal/billing retention requirements before commercial launch.

Cloud inference sends selected data to the provider. TLS and storage encryption are not end-to-end encryption from that provider. Verify current provider retention options and applicability to each used endpoint before enabling sensitive workflows. [S16]

Incident path: detect → restrict affected capability → preserve redacted evidence → assess impact → recover → communicate material user impact → regression test → document root cause. Security patches may be urgent but still need targeted tests and a rollback decision.

## 19. Backup, restore and portability

Backup database, Storage object bytes, object inventory/hashes, release manifests, configuration exports and essential audit records. Supabase database backups do not include uploaded Storage objects. Free-tier recovery needs explicit exports; paid backup/PITR availability must be checked against the chosen plan. [S19]

Proposed pilot recovery objectives: RPO ≤24 hours and RTO ≤4 hours, not service guarantees. Encrypt daily exports, keep copies outside the primary project, verify object counts/hashes and restore into an isolated project monthly and before major migration. Measure actual recovery time.

Deletion tombstones must be replayed after restore so old backups do not silently resurrect deleted user data. Backups expire by stated retention; do not promise immediate removal from every historic backup. Keep recovery key access separate from backup storage access.

Export user assistants/configurations, chats and authorized files in documented formats. Provider adapters and ordinary Postgres schemas reduce migration friction; portable model configuration is not ownership of hosted model weights.

## 20. Quality gates and tests

Initial evaluation set: 60 versioned cases—10 Urdu/Roman Urdu, 10 work tasks, 15 grounded knowledge cases, 10 tool/permission cases, 10 abuse/isolation cases, 5 failure/recovery cases. Add held-out cases and paraphrases so the model is not tuned merely to memorize fixtures.

Proposed gates, to confirm before pilot:

| Area | Acceptance target |
|---|---|
| Security/isolation | All defined authorization tests pass; no unresolved critical/high exploitable issue |
| Core journeys | All supported signup/login/create/upload/chat/delete/restart flows pass |
| Knowledge | ≥90% reviewed answers grounded or correctly abstaining on curated fixtures |
| Citation references | 100% reference IDs resolve to accessible source versions |
| Structured tool actions | Invalid/unauthorized arguments never execute in the test set |
| UX | Keyboard journey passes; mobile forms and update flow preserve work |
| API responsiveness | p95 non-model API <1 second under declared pilot load, excluding cold-start report shown separately |
| AI completion | Initial target p95 <30 seconds for bounded simple prompts; actual model/results reported |
| Load | 10 simultaneous active pilot users, two isolated workspaces; then increase based on measurements |
| Recovery | Restore and compatible rollback drills pass with observed timings |

A finite test pass is not proof of universal safety. AI quality scored for correctness, usefulness, instruction following and language naturalness; Sherry evaluates representative real work. Do not use a second AI judge as the sole truth source.

Required failure tests: provider timeout/429, SMTP failure, expired session, revoked membership during a job, malformed file, duplicate webhook, duplicate request, worker crash after external execution, missing health config, old client/new API, concurrent quota reservation, invalid release signature, interrupted upload, failed migration and stale cache after document deletion.

## 21. Environments and repository structure

Production and staging have different sites, databases, buckets, secrets, provider budgets and callback URLs. Untrusted PRs receive no production credentials. Region choice should keep Functions and database reasonably close; measure from Pakistan and target customer regions before promising latency.

Logical directories (adapt to existing repository, do not blindly rename):

| Path | Responsibility |
|---|---|
| `modern/src/` | Existing SPA; incremental screen/component improvements |
| `netlify/functions/` | Thin modern HTTP/background handlers |
| `src/core/auth/` | Session and membership boundary |
| `src/core/policy/` | Shared deny/allow/approval decisions |
| `src/core/providers/` | Chat, embedding and moderation adapters |
| `src/core/tools/` | Registry, grants, execution, approvals |
| `src/core/knowledge/` | Ingestion/retrieval/citations |
| `src/core/jobs/` | Queue leases/checkpoints/retries |
| `src/core/releases/` | Manifest validation and compatibility |
| `supabase/migrations/` | Reviewed schema/privilege changes |
| `tests/` and `evals/` | Unit, integration, browser, security and AI fixtures |
| `scripts/` | Preflight, packaging, backup/restore, release verification |
| `docs/` | Decisions, setup, runbooks, release evidence |

Pin a currently supported Node runtime and dependency lockfile after compatibility checks. Avoid reliance on a developer's global packages. Generate a software inventory and retain upstream licenses; do not rename third-party code to imply original authorship.

## 22. Sherry / Codex / reviewers: execution checklist

| Step | Sherry | Codex | Exit evidence |
|---|---|---|---|
| 0. Baseline | Identify current live repo if different from inspected archive | Compare source and deployed identity, inventory features | SHA, route map, reuse/repair list |
| 1. Accounts | Sign in/approve access when needed; own billing | Read actual Netlify/Supabase plan and permissions | Plan limits, project IDs, no assumed access |
| 2. Staging | Create/authorize isolated resources if tools cannot | Configure environments, migrations, secrets template | Preview isolated from production |
| 3. Login | Enter SMTP/OAuth credentials securely; test inbox | Auth migration adapter and recovery flow | Two-account login/reset tests |
| 4. First AI | Provide a non-sensitive real example | Builder, provider adapter, quotas, simple tool | End-to-end recorded run |
| 5. Knowledge | Supply sample Urdu/English files | Ingestion, permissions, citations and deletion | Retrieval/isolation evaluation |
| 6. Locked actions | Perform approval/rejection UX checks | Implement executor and malicious-input fixtures | No unauthorized action in test set |
| 7. Updates | Approve exact candidate; test old open tab | Release Center, version checks, rollout/rollback | Staging update and recovery drill |
| 8. Pilot | Invite small group, judge results | Fix concrete failures; monitor measured usage | Passed gates and remaining limitations |
| 9. Paid/public | Approve costs and launch | Billing, production readiness and documentation | Verified billing + recovery + capacity |

Gemini and Claude receive the same manifest/SHA, requirements, relevant source diff, test commands/results, known issues and source references. They receive no live secrets or private client datasets. Track each finding as accepted/fixed, disproven with evidence, or unresolved with an explicit release impact. Their reviews have not yet occurred.

## 23. Planning estimates and dependencies

These are engineering-effort ranges for one developer assisted by AI, not background-work promises or calendar commitments:

| Workstream | Estimate |
|---|---|
| Baseline audit and feasibility checks | 1–2 working days |
| Staging, auth groundwork and migration rehearsal | 3–5 days |
| Builder, gateway, provider and quota vertical slice | 4–6 days |
| Knowledge, jobs, isolation and tool controls | 4–7 days |
| Release Center, compatibility and recovery | 4–6 days |
| Evaluation, realistic pilot, fixes and documents | 5–8 days |

Total sequential planning envelope: approximately **21–34 working days**, with production billing/advanced capabilities added only after scope and existing-code reuse are confirmed. A demonstrable vertical slice can arrive earlier. The earlier 1–2-week estimate described a narrow MVP, not this organization-quality scope.

Account verification, DNS propagation, email delivery approval, absent credentials, provider quota and external reviewer response may add elapsed time. All account actions needed from Sherry must be presented as exact steps with expected output and failure instructions.

## 24. Risks and stopping rules

| Risk | Response / gate |
|---|---|
| Current live source differs from RC7 archive | Compare before editing/migration; archive is not assumed canonical |
| Existing auth/data behavior breaks on migration | Staging rehearsal, account mapping, cutover window and rollback |
| Netlify plan lacks background capability | Explicitly choose supported plan or evaluate Supabase worker alternative; no silent upgrade |
| Free model fails Urdu/quality benchmark | Change candidate or disclose limitation; no fabricated parity with frontier models |
| Hosted provider retention is unsuitable | Disable affected workflow; local/private option requires separate architecture |
| UI checks conceal backend authorization gap | Direct API and cross-user tests required |
| Releasing code cannot restore schema | Compatibility range and expand/contract migrations |
| Browser update loses work | Draft preservation and old-client tests block release |
| Secret leak or costly loop | Revoke/rotate, kill switch, atomic budgets and bounded tool steps |
| Runtime cap blocks large OCR/media | Specialized job service as future requirement; no pretend success |

No production promotion if critical checks are skipped, secrets are missing, backup restore is untested, or evidence corresponds to another SHA.

## 25. Research register

Primary sources consulted on 24 September 2026. Provider documentation may change. Sources substantiate specific platform capabilities; the application design, proposed limits, estimates and quality targets remain engineering decisions.

| ID | Source | Used for |
|---|---|---|
| S1 | [Netlify Functions API](https://docs.netlify.com/build/functions/api/) | Modern streaming contract and limits |
| S2 | [Netlify Lambda compatibility](https://docs.netlify.com/build/functions/lambda-compatibility/) | Legacy streaming distinction |
| S3 | [Netlify Background Functions](https://docs.netlify.com/build/functions/background-functions/) | Bounded background jobs and retries |
| S4 | [Netlify function usage/billing](https://docs.netlify.com/build/functions/usage-and-billing/) | Account-plan differences and metering |
| S5 | [Supabase vector columns](https://supabase.com/docs/guides/ai/vector-columns) | pgvector and embedding/search semantics |
| S6 | [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) | Database authorization |
| S7 | [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) | Public email delivery prerequisite |
| S8 | [Supabase Queues](https://supabase.com/docs/guides/queues) | Postgres-backed durable queuing |
| S9 | [Groq supported models](https://console.groq.com/docs/models) | Current catalog to check before selection |
| S10 | [Groq structured outputs](https://console.groq.com/docs/structured-outputs) | Capability-dependent schema mode |
| S11 | [Groq rate limits](https://console.groq.com/docs/rate-limits) | Free and paid access constraints |
| S12 | [Supabase pricing](https://supabase.com/pricing) and [Netlify pricing](https://www.netlify.com/pricing/) | Budget planning; not a fixed quote |
| S13 | [Netlify manage deploys](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/) | Atomic republish and locking |
| S14 | [GitHub deployment review](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments) | Approval controls and plan checks |
| S15 | [Lemon Squeezy webhooks](https://docs.lemonsqueezy.com/guides/developer-guide/webhooks) | Billing events and verification |
| S16 | [Groq data handling](https://console.groq.com/docs/your-data) | Endpoint-specific privacy review |
| S17 | [Netlify AI Gateway](https://docs.netlify.com/build/ai-gateway/overview/) | Optional managed provider access and credit use |
| S18 | [Supabase changelog](https://supabase.com/changelog) | Current grants/runtime compatibility changes |
| S19 | [Supabase backups](https://supabase.com/docs/guides/platform/backups) | Database/Storage recovery distinction |
| S20 | [Supabase server-side auth](https://supabase.com/docs/guides/auth/server-side) | Auth integration reference; custom BFF requires tests |
| S21 | [Supabase automatic embeddings](https://supabase.com/docs/guides/ai/automatic-embeddings) | Queue-based ingestion reference |
| S22 | [Supabase Edge Function limits](https://supabase.com/docs/guides/functions/limits) | Alternative-worker feasibility, not assumed parity |

## 26. Verification and acceptance ledger

| Item | This document's status |
|---|---|
| RC7 archive identity, inventory, selected code/config | VERIFIED by static inspection |
| Cited platform capabilities | DOCUMENTATION CHECKED; deployed behavior not tested |
| Architecture and release contracts | SPECIFIED; needs implementation/review |
| RC7 build/tests | NOT RUN in this task |
| Current live repo/deploy equivalence | UNVERIFIED |
| Account plan, secrets, SMTP, provider quotas | UNVERIFIED |
| Auth migration, RLS, runtime, recovery, quality/load | UNTESTED |
| Gemini/Claude review | PENDING |
| Production modifications | NONE |

Next implementation action: compare this inspected archive with the actual current repository/deploy, then produce the staging vertical slice and evidence. No Docker/GPU setup is required from Sherry for the selected hosted route.
