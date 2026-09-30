# Known Limitations — Phase 7 durable automation release

1. Live Netlify deployment is not part of this local correction release and remains unverified here.
2. Production DNS/TLS, real-device responsive behavior, OAuth connectors, real AI providers, Brave Search, YouTube quota behavior, and Lemon purchase/refund/revocation lifecycle require their actual credentials/accounts/devices and remain unverified.
3. Guest AI is intentionally defaulted off until the actual production site's abuse/cost controls are verified.
4. CSP retains `unsafe-inline` for compatibility with the recovered static site.
5. URL-audit SSRF protection blocks private/special networks and redirects, but a dedicated controlled egress fetcher would provide stronger DNS-rebinding resistance.
6. The Local Browser Bridge source and browser-independent checks are included. Its runtime QA is intentionally separate (`npm run qa:bridge`) because it requires Chrome, Edge or Chromium installed on the machine. Desktop Chromium/native and Android packages are separate later phases.
7. Aethex Council is not part of this codebase/release and must remain separate.
8. Durable scheduled execution requires a published Netlify deploy, Netlify Blobs, `AUTOMATION_INTERNAL_SECRET`, an active AethexFlow entitlement and at least one configured AI provider. Scheduled functions do not run on deploy previews.
9. Phase 7 unattended jobs execute AI prompts only. Connector OAuth actions, browser control, payments, publishing, deletion and other external writes are intentionally excluded.
10. Scheduler dispatch is capped at 25 due jobs per minute and the global scan is capped at 500 stored jobs in this release. Larger scale requires pagination/queue observability work.
11. Browser notifications appear only when the user has granted permission and the browser later polls the result inbox; the durable result itself remains server-side.
12. License-bound schedules pause when the signed entitlement window expires and resume only after license reactivation. This prevents indefinite execution from an expired entitlement.
13. GPT-Live WebRTC and OpenAI natural TTS are implemented and locally contract-tested, but real microphone/audio latency, interruption quality, and Urdu/Roman-Urdu pronunciation are not verified until post-deploy browser tests are run.
14. OpenAI documents its built-in TTS voices as optimized for English. Azure's documented `ur-PK` neural voices are a researched optional fallback, not a dependency in this release.
15. Project files remain privacy-bounded local Library records with explicit source linking; this is project-scoped context, not a claim of full cloud-synced ChatGPT Projects parity.
