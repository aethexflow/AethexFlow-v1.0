# AethexFlow AI — private online memory setup (RC11 memory integration)

**Scope:** Public AethexFlow AI only. Aethex Council is not included. This package changes source locally; it does not create a Supabase project or deploy to your Netlify account.

## Installation: staging first

1. Create a *dedicated private Supabase project for AethexFlow AI* in your own account. Do not use a shared/Council database. In Supabase SQL Editor, run `supabase/migrations/20260916_private_memory.sql` followed by `supabase/migrations/20260917_durable_knowledge.sql`. Confirm there are no SQL errors. The second migration adds server-only encrypted TXT knowledge lifecycle tables; PDF ingestion remains disabled.
2. In the SQL Editor verify access restrictions:

   ```sql
   select
     has_table_privilege('anon','public.aethex_memory','SELECT') as anon_read,
     has_table_privilege('authenticated','public.aethex_memory','UPDATE') as authenticated_write,
     has_table_privilege('service_role','public.aethex_memory','SELECT') as server_read;
   -- Expected: false, false, true
   select relname, relrowsecurity from pg_class
   where oid in ('public.aethex_memory'::regclass,'public.aethex_memory_versions'::regclass,'public.aethex_memory_audit'::regclass);
   -- Expected: all true.
   ```

3. Set these **server-only Netlify environment variables** in a STAGING site:

   ```text
   AETHEX_MEMORY_MODE=online
   SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   SUPABASE_SECRET_KEY=(dedicated sb_secret_ key from your project)
   AETHEX_MEMORY_ENCRYPTION_KEY=(64 randomly generated hexadecimal digits, different from master/session secrets)
   ```

   The code also accepts `SUPABASE_SERVICE_ROLE_KEY` as a legacy alternative. Never use a publishable/anon key for the server memory API, and **never paste the secret or encryption key in chat, public files, screenshots or browser settings**. Generate your memory encryption key locally with `openssl rand -hex 32`; on Windows PowerShell, use ` $b=New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [BitConverter]::ToString($b).Replace('-','').ToLower() `.

   Existing authenticated Account and Owner sessions must still work. The memory API uses them; it does not invent a second login. Do not enable memory until the DB migration succeeds and the encryption key is backed up securely.

4. Run `npm run check` and `npm test`. In a protected staging environment, run `npm run memory:preflight:live` (prints no keys). Upload the full project root to Netlify as a **new staging deploy**, build command `npm run build`, publish `dist`, functions `netlify/functions`.
5. On the staging site, check `/api/memory?action=status` reports `{online:true,configured:true}`. A direct unauthenticated `/api/memory` request must return HTTP 401. Sign in with two *different accounts*; ensure each sees only its own memory. The owner sees only the `core` vault. Check create/edit/version/archive/restore/permanent-delete and that browser refresh retains server records. Never place real customer secrets in tests.
6. In owner workspace → **Verified Memory**, create a core Candidate and explicitly approve it with evidence. Set visibility to `Public AI` if intended for public answers. A trusted/public record should be retrievable by AI; a candidate, archived, owner-private, or expired record must not be. Existing owner Blobs training is **not retrieved** when `AETHEX_MEMORY_MODE=online`; use **Import legacy owner teaching as Candidates** and review each one before approval.
7. Test failure cases with a *staging test record*: failed database fetch should not produce an invented memory; invalid encryption key or modified ciphertext should fail without returning plaintext. Verify release rollback, database backup and restore separately before public cutover.

## Memory behavior implemented

- **Encrypted server-side records**: AES-256-GCM encrypts title, content, summary and tags; blind HMAC token index supports keyword retrieval without storing plaintext search terms. Metadata such as scope, kind, status, date, source reference, and project ID are not encrypted, but DB grants/RLS prohibit access by client roles.
- **Scopes**: owner-controlled `core` vs isolated per-account `user`. Owner cannot browse user memories through this API. No Aethex Council data or cross-user training.
- **Learning**: owner and users submit Candidate records; only authenticated owner explicitly approves shared knowledge. Explicit user *preferences* can be active as user-stated (not independently proven) and can be re-confirmed after edit. Other user claims remain Candidate; an autonomous evidence-verifier/reviewer for private user factual claims is not implemented yet.
- **Status**: Trusted, Candidate, Archived, Rejected. Only Trusted, unexpired, authorized records are included in AI context. The encrypted revision history is DB-trigger maintained with optimistic version checking; RESTORE always returns a Candidate until reapproved.
- **Edit/delete**: status changes immediately affect retrieval. Permanent delete removes active content and snapshots; a minimal audit tombstone with record ID/action remains. Database backups may retain older copies until backup expiry—plan deletion/retention separately.
- **Retrieval**: bounded indexed keyword matching + relevance, not yet embeddings/pgvector semantic search, AI model fine-tuning or fully autonomous source verification. Public/owner legacy learning falls back **only if** memory mode is not set to `online`.
- **Privacy boundary**: Existing RC11 chats, projects and local Library still use the old browser-local workspace store. This integration moves only the new **Memory** feature online; account-data and chat-sync migrations are a separate phase. Browser BYOK direct-to-provider calls do not use this server memory API.

## Production prerequisites that this ZIP cannot test

Supabase SQL execution, RLS/GRANT results on the real database, real Netlify installation and function bundling, password/Google auth, rate limiting at the edge, email, billing, real providers, encrypted database backup restoration and physical browser/device tests. Use live checks before saying production-ready.

## Operational safety

- Rotate a compromised Supabase key immediately. Changing the memory encryption key without migration makes old records unreadable; securely back up the key separately from DB dumps.
- Never use ordinary browser localStorage as a fallback for online memory. If the DB is unavailable, the memory API fails explicitly and online-memory AI requests fail closed rather than silently using a different memory source.
- Record/egress limits apply. Free-tier project pausing and resource quotas require monitoring; a free plan is not guaranteed permanent production infrastructure.
- Avoid broad automated learning from raw chats. User consent and evidence review are required before adding durable memories. Owner global policies have their own explicit approval workflow.
