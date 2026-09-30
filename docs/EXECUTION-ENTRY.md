# Execution entry — sanitized RC12 staging codebase

This package contains actual TypeScript SPA, Netlify functions, tests, and memory migration source from the RC12 staging snapshot, **not a proven production HEAD**. Its original source and previous test results were recorded outside this sanitized copy. Do not assume the remote branch is older, or that live auth/memory/payment works.

## Local gates (Node 22)

```sh
npm run check
npm test
npm run qa:netlify-clean
```

Run the above and record evidence before any edits. No live production environment, API key or third-party permission is included. Don't deploy or migrate production SQL without explicit approval. Read `SECURITY.md` and `docs/ONLINE-MEMORY-SETUP.md` before touching access or memory; the latter describes setup only and must not be run blindly.

First task: inspect source and baseline, compare actual tests against requirements provided separately in ChatGPT, implement only an approved ticket on a branch, and run regression tests.

The previously bundled client imagery and private/owner documents were intentionally omitted. Do not regenerate or restore them without source authorization; if a missing asset is needed, use approved replacement assets.
