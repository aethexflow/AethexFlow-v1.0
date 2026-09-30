# R8 security release gates

Referenced by `DEPLOY-ONCE.cmd`. These are the live checks that must be completed and recorded on a
preview/staging deploy **before** the same source is published to production. Automated checks
(`npm test`, `npm run qa:netlify-clean`) do not replace them: they never contact real providers,
real OAuth or a real database.

Do not put secret values, tokens, client media or private chats in evidence notes or logs.

## Gates (record evidence for each)

1. **Two-account OAuth and logout isolation.** Sign in with two different accounts (separate browsers
   or profiles). Confirm neither account can see the other's data, and that logout ends only that
   account's session.
2. **API keys.** Provider keys are set only in the Netlify environment or the Owner vault. Confirm
   no secret value is echoed by `/api/health`, `/api/config`, `/api/owner/environment`, or in
   function logs.
3. **Supabase policy** (only if `AETHEX_MEMORY_MODE=online`). Access is server-side credentials only;
   browser code never receives `SUPABASE_SECRET_KEY`; the memory route fails closed when
   `AETHEX_MEMORY_ENCRYPTION_KEY` is missing. See `docs/STAGING-DEPLOYMENT-CHECKLIST.md`.
4. **Owner and Team authorization.** Owner and Team endpoints (`/api/owner/*`, `/api/ops/*`,
   `/api/team/*`) reject requests without a valid owner session/cookie, and a Team member cannot
   reach Owner-only actions.
5. **Browser and device.** Exercise the main flows in current Chrome, Safari and Firefox on desktop
   and on a phone; confirm the owner workspace path is not indexed (`X-Robots-Tag` header present).
6. **Privacy and data-deletion support.** `/privacy`, `/terms`, `/data-deletion`, `/cookie-policy`
   and `/refund-policy` load; `POST /api/data-deletion-request` works end to end on preview.
7. **Actual production domain.** Confirm `AETHEX_PUBLIC_SITE_URL`, the Google OAuth redirect URIs
   (`/api/account-google/callback`, `/api/connectors/oauth/callback`) and the API CORS origin in
   `netlify.toml` (currently `https://aethexflow.online`) match the domain being released.

## Sign-off

Type `R8-LIVE-GATES-PASSED` in `DEPLOY-ONCE.cmd` only after every gate above has recorded evidence.
If any gate fails or cannot be tested, production stays unchanged.
