# AethexFlow R8.9 Merged Patch Manifest

Version: `2026.09.30-R8.9-merged-blobs-knowledge-fix`

This patch merges:

- R8.8 verified AI identity, public health/config privacy, Owner/Team panel retention, Studio v0.2, and memory sample fixes.
- R8.9 Netlify Blobs site-scoped storage fixes and Durable Knowledge 404/migration diagnostics.

## Apply target

Apply over the current R8.7/R8.8 project root. Do not delete existing files. Overwrite matching files only.

## Still required after deploy

If Durable Knowledge still reports missing DB tables, apply:

```sql
supabase/migrations/20260917_durable_knowledge.sql
```

## Verified locally

- Patch has no overlapping conflicting paths between R8.8 and R8.9 sources.
- Public AI identity remains `AethexFlow AI`.
- Public health/config responses hide backend provider/model details.
- Runtime owner/knowledge stores use site-scoped Netlify Blobs helper instead of deploy-scoped `getDeployStore()`.
