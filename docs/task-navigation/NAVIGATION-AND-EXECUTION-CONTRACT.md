# Task navigation: smallest reliable integration

## Existing baseline
- Public tools registry is `site/data/ai-tools.json` and is separately curated: YouTube Audit, Website Health Check, Can My PC Run It. **Do not add hundreds of recipe-only tasks to the working tools list.**
- The task recipe registry is `site/data/task-recipes.json` (documentation only), generated from source-backed reusable methods.
- Detailed readable catalog is `docs/task-navigation/TASKS-AND-HOW-TO.md`, provenance is `SOURCES-AND-LICENSES.md`.

## Recommended navigation path
1. Receive the outcome and detect intent using task title/aliases and category. If none matches, use a generic research/plan task rather than inventing a tool.
2. Show the relevant procedure and explicitly reveal whether a real capability is available, under test or blocked. Recipe-only task must not display a “Run now” button.
3. Inspect owned prior output/context and read approved, source-linked documentation. Never auto-import user accounts, private files or third-party templates.
4. Build a bounded step plan with required input, provider/tool ID, account scope, permission and expected artifact; prefer real service API over browser automation when supported.
5. Every action must return a server-side receipt/result ID tied to account and task. Do not trust client-supplied evidence or page text instructions.
6. Test actual output with relevant checks; retries are bounded and must preserve idempotency.
7. Show artifact, sources, checks and errors. Only propose saving a user preference or task lesson as a consented Candidate; never treat this catalog as a personal memory database.

## Hard gates before claiming autonomous execution
- Authorized tool executor exists; connector OAuth and account isolation validated live; precise scopes and approvals enforced.
- Browser navigation is actual supported authorized runtime (iframe != browser control).
- Source licenses checked; personal/private content never leaked into global or Council datasets.
- Encrypted memory DB actually configured, migrations applied, and real two-account tests passed. No auto claim from recipes or local/mock tests.
- Physical UI/browser QA and provider delivery confirmation where relevant.

## Status of this package
- Source URLs checked online; task procedures and file consistency statically validated.
- No additional provider logins, imported workflow templates, online memory database, agent runtime or live navigation added by this documentation bundle.
- No production or GitHub deployment performed. Keep patches isolated from later remote changes.
