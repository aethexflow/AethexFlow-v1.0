# R8.9 Blobs + Knowledge Error Fix

## Fixed

- Runtime stores no longer use Netlify deploy-scoped `getDeployStore()` for owner/runtime data.
- Owner config, encrypted owner vault, update jobs, owner inbox, owner training, connector sessions and ops probe storage now use site-scoped Netlify Blobs.
- This removes the common `MissingBlobsEnvironmentError` path where Netlify asks for `deployID` when runtime context is not injected.
- Durable Knowledge Supabase 404 now reports the real missing migration action instead of the vague `Private knowledge database error (404)` message.

## Still required

If `/api/knowledge` reports missing Durable Knowledge tables, run:

```sql
supabase/migrations/20260917_durable_knowledge.sql
```

That SQL must be applied in Supabase before durable document knowledge can work. The app cannot create those private tables from a public browser call.

## Notes

- Public AI identity remains `AethexFlow AI`.
- Backend providers remain hidden from public health/config responses.
- Netlify Blobs should be available automatically inside Netlify Functions. If a function is run outside Netlify Functions/CLI, manual `siteID` and `token` are required by Netlify Blobs.
