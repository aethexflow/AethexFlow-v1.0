# Netlify staging deployment checklist

This checklist is for staging verification only. Do not deploy production or mutate live data.

## Required environment variables
- `AETHEX_MEMORY_MODE`
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `AETHEX_MEMORY_ENCRYPTION_KEY`
- `AETHEX_MASTER_KEY`
- `ADMIN_SESSION_SECRET`
- `ACCOUNT_SESSION_SECRET`
- Any provider-specific keys required by the selected AI backend

Do not echo secret values in logs, screens, or commit messages.

## Staging checklist
1. Create a Netlify staging site or preview environment that is isolated from production.
2. Copy the non-secret environment values from the approved staging config only.
3. Confirm the site is using the same code revision that passed local checks.
4. Verify `npm run check`, `npm run build`, and `npm test` in the staging environment.
5. Confirm the memory route fails closed when encryption is missing.
6. Verify Supabase access is restricted to service-role-only configuration and no public customer data is exposed.
7. Run smoke tests for account auth, memory create/update/retrieve/delete, and cross-user isolation.
8. Confirm deployment logs do not print secrets or tokens.
9. Stop and escalate if any environment variable or DB permission is missing or incorrect.

## Supabase memory integration checks
- `GET /api/memory?action=status` returns `online: true` and `configured: true` only when the required variables are set.
- `POST /api/memory` stores encrypted user-scoped memory records and rejects invalid secret values.
- `GET /api/memory` returns only the signed-in account scope and never other users' records.
- `PATCH /api/memory` rejects stale versions and preserves version history.
- `DELETE /api/memory` removes both the active record and version snapshots.
- Tampering with ciphertext triggers a fail-closed integrity error.
- Only explicit server-side credentials are used; browser code never reads `SUPABASE_SECRET_KEY`.

## Abort conditions
- Any missing or invalid secret key
- Any public visibility leak of user-owned memory data
- Any live DB mutation outside the staging database
- Any unreviewed credential or token in logs, screenshots, or issue comments
