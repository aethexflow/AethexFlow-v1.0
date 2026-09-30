# Data-flow and verification matrix — 2026-09-20

| Data/activity | Where stored/sent | Actual status |
|---|---|---|
| Private My Workspace tasks, ledger, workflow | AES-GCM ciphertext in local browser storage, account-bound; passphrase stays local | Implemented, unit-tested; production multi-account audit pending |
| Workspace encrypted backup | Local downloaded file, never automatically uploaded | Implemented; backup+unlock must be tested on owner's Windows |
| Normal chat, Library, projects, personal Tool Creator | Account-namespaced localStorage plaintext | Account separation tested; at-rest encryption MISSING |
| Guest personal state | Memory-only, no new personal persistence | Implemented, tested |
| Custom API endpoint and BYOK key | Endpoint per-account localStorage; key per-account sessionStorage | Implemented, tested; at-rest endpoint plaintext |
| Browser cookies, logged-in sites | Per-account local Chromium profile, visits exchange normal web traffic | Local bridge implemented; same-PC malware and live website QA missing |
| Local mini docs + approved skills | Local companion/data files restricted by OS user, plaintext | Local-only, not account-identity bound; same OS-user access risk |
| Chat request to online Aethex/provider | Prompt, recent messages and submitted attachments travel to internet | INTENTIONAL external processing; user-facing disclosure; do not upload secrets |
| Google/Search query | Public redacted query to search provider | INTENTIONAL network; source verification required |
| Aethex account, recovery | Account metadata + salted password hash on auth server; email provider receives email | Required online auth; delivery/OAuth not verified live |
| Customer memory on server | Disabled for user via API; public-only knowledge retrieval in AI | Implemented / test-covered; owner/core knowledge remains separate |
| Customer scheduled jobs on server | Disabled for licensed accounts; user-facing workflows local plans only | Implemented; background local scheduler NOT present |
| Unknown-question escalation to owner | Automatic forwarding removed | Implemented / static regression test |
| Natural read-aloud | Requested reply text is sent to the configured OpenAI TTS route only when the user plays it or enables auto-read | AI-voice disclosure in Settings; sensitive-looking text blocked; browser/system fallback available |
| Live Voice | Microphone media goes to OpenAI only during an explicitly started WebRTC session; bounded recent chat + active-project context may seed that session | Explicit opt-in; server-side API key; `store:false` requested; production provider behavior still requires external verification |
| Browser/device voice fallback | Explicit opt-in, may process via browser/OS vendor | User informed; fully offline voice engine is NOT bundled |
| Project context | Project instructions + only explicitly linked Library source excerpts are sent with that project's online AI/voice requests | Explicit linking is the permission boundary; starting ordinary/temporary new chat clears active project |
| CAPTCHA/OTP/passkeys | User completes in browser when challenged | No autonomous CAPTCHA solving; task verification afterwards |
| Model weights | NOT IN ARCHIVE; checksum-verifying HTTPS downloader | Missing; cannot claim fully offline AI until installed |

**Recovery:** resetting the Aethex website password restores website access but not the encrypted local vault passphrase. Without that passphrase and viable backups, locally encrypted content is not recoverable. Keep encrypted backups and recovery instructions private.

**Scope warning:** This is a code-level source audit, not a penetration test. Credential phishing, OS compromise, untrusted web pages, external provider retention rules, websites' tracking, and same-origin XSS remain relevant risks. Client/third-party terms, CAPTCHA restrictions, and external service limits apply.


## R8 recovery/security candidate addendum (2026-09-29)

- OpenAI ordinary Responses and streaming now request `store:false`; provider abuse-monitoring/retention remains separately governed. Live calls not verified.
- Connector OAuth tokens now reside as AES-GCM ciphertext in per-account private Netlify Blobs. Browser receives only a reference cookie, server verifies account + session version each access; logout revokes all devices' account sessions and Aethex connector references. Live two-account staging unverified.
- Connected-service write actions return 409 until server-issued one-use approval is implemented; Google Drive starts `drive.file`, Gmail read-only. Remaining third-party scopes require separate least-privilege remediation.
- Cross-vendor AI retries off by default unless an explicit caller override; user-facing disclosure/approval UI still needs review before production.
- Automated deletion form returns 503 `DELETION_QUEUE_UNAVAILABLE`, not falsely accepted. Contact route is manual; no durable automated erasure queue.
- Chat/projects/local Library plaintext localStorage, optional server-side plaintext Library, broad CSP and vendor OAuth scopes are known open issues. Do not market as end-to-end encrypted, zero-retention, or fully private.
- Cloudflare Pages packaging is frontend + same-origin Netlify API gateway; the same backend/storage retention model still applies.
