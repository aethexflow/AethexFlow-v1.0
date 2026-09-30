# AethexFlow AI — canonical PUBLIC product requirements

Date: 2026-09-17. Scope: PUBLIC/COMMERCIAL AethexFlow AI within the wider Aethex Flow ecosystem. This is a requirements document, not a claim of a working release.

## Product identity, newer decisions first
1. **AethexFlow AI is the user-facing default**, a general-purpose multilingual AI operator, not an OpenRouter product, a YouTube-only bot or a static set of training files. The normal user should not be forced to choose a model, supply an API key, connect an external account or understand technical terms.
2. Aethex's own intelligence means its *actual owned product software*: runtime behavior, knowledge/memory, orchestration, tool use, source checking, cost control, evaluation and optionally a hosted/open-weight inference model. It must genuinely answer when configured, not imitate inference with static text. Display its underlying provenance honestly in relevant technical/admin disclosures; do not misrepresent a router or open-weight checkpoint as a foundation model trained from scratch.
3. Support normal open-domain conversation, reasoning, writing, coding, research, files, images and editing, voice/STT/TTS, projects, saved work, browser/agent navigation, specialist tools, scheduled work, owner teaching and permission-controlled external actions. Only show working features as enabled; advanced/unverified features belong under Settings > Beta > Test Features, default OFF.
4. **No core connector dependency**: public chat + owned memory/knowledge + enabled model should function without Gmail/Drive/etc. For current public information, use public web when available; otherwise explain that verification is unavailable.
5. Default economical route: own configured inference/runtime when genuinely available and tested; optionally owner-managed licensed provider fallback; optional user-authorized BYOK/linked subscription if that integration is permitted and verified. AethexFlow AI remains the interface identity. Never silently bill either party or confuse a GitHub Copilot subscription with universal commercial inference credits.
6. User wishes to minimize repeated API setup: normal users should need zero keys when platform-managed AI is funded/enabled. Optional connections use one-time OAuth or encrypted stored credentials with explicit consent, revocation and expiration handling; never claim all providers support subscription-based delegated use.
7. Aethex Council is PRIVATE and SEPARATE. **Never** import Council code, UI identity, model config, routes, auth, user data, knowledge/memory, credentials, release artifacts or backups here. Owner/Business Admin for the public product is also not Council.

## User experience
- Premium, restrained, responsive red/white light and red/black dark; clean chat-first workspace. Minimal dashboard; advanced controls in Settings/admin. Accessible typography, scroll, mobile layouts, visible loading/errors, working navigation and browser route refresh.
- Front page: AethexFlow AI, curated actual tools, project access; service and legal pages separate. No placeholder tools or mock outcomes presented as real.
- Single conversation may request full outcomes: interpret intent -> recover authorized context -> select route/tools -> authorize necessary action -> execute -> independently verify -> deliver result/file -> store only consented reusable lesson.
- Display realistic progress for lengthy jobs; task queue/retry and resumable checkpoints as needed. Do not promise background work without a real durable worker/scheduler.
- Build early and test release artifacts. Web is the existing TypeScript SPA/Netlify base; Windows/Android/iOS are distinct later clients reusing a shared backend/API where appropriate, NOT already compiled apps. Native browser/extension/codec and Apple signing need respective platform QA.

## Capability ledger: required outcome, not proof of implementation
| Domain | Expected behavior | Evidence required |
|---|---|---|
| Chat/AI | Works with configured inference, stream/error/fallback handling, no fabricated answers | Real provider response + outage test |
| Own model path | Runnable Aethex-operated open-weight inference option, licensed weights and measurable task quality | Hosted endpoint, inference benchmark, cost/license review |
| Knowledge | Teach approved books/PDFs/docs/notes/images/audio where real ingestion exists; cited retrieval | Import -> chunk -> query -> source citation -> edit/delete/reindex |
| Memory | Session/user/project/owner policy/knowledge/skills/corrections/telemetry scoped correctly | Persistence, owner/user authorization, candidate/trusted/archive tests |
| Actions | Research, tools, file edits, browser/code only through validated tool results | Task -> actual tool call -> artifact -> independent verification |
| Integrations | Optional connectors, permitted APIs/MCP, one-time consent, disconnect/revoke | Real OAuth, scope and negative tests |
| Voice/media | Real output assets where providers/services exist; graceful unavailable states | Device/STT/TTS, image generation/edit, export integrity |
| Owner training | Private owner studio: text, book, docs, image, audio + reviews and versioning | Authenticated end-to-end tests, no auto-publication |
| Commerce | Entitlements, paid tools, refunds, quotas/cost controls | Real sandbox/live payment lifecycle, authorization |
| Browser | Real supported navigation (iframe != arbitrary Chromium embedding) | Physical browser/bridge tests |
| Security | Server-side authorization, secrets isolation, safety switch and audit | Multi-account negative tests, failure mode, rollback |

## Curated public tools and scope boundaries
Keep the actual YouTube Audit / Forecast + Growth Plan, Website Health Check and Can My PC Run It tool paths; specialist engines should use real source data and deterministic calculations before model prose. YouTube CTR/retention are private unless the user supplies verified analytics; predictions are ranges, not fabricated certainty. The Windows/Android dubbing Player is a *separate product/workstream*, not a placeholder inside AI Tools. Owner-only Tool Creator outputs stay private to their user/entitlement; do not leak generated tools between accounts.

## Knowledge and ethical quality
Honest evidence, privacy, affordable pricing and minimal friction. Never auto-merge personal memories or train on other users' chats. Preserve author/edition/page/reference for books; for religious sources, differentiate scripture, translation, hadith grading, tafsir, jurisprudence, author commentary and unverified claims. Do not invent text or references, and never present source-map guidance as though full canonical corpora have been ingested.

## Non-goals for first rollout
No home-built foundation model from scratch as a prerequisite; no guaranteed offline cloud-provider inference; no implicit access to users' GitHub Copilot/GPT/Claude web subscriptions; no unchecked unbounded agent autonomy; no production deploy without authorization; no misleading feature completion claims. Choose the smallest measurable implementation that produces a real answer and finished work.
