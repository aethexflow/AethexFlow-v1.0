# AethexFlow R8.8 Update Manifest

Version: `2026.09.30-R8.8-live-panel-studio-fix`

## Included fixes

- Public/default AI identity remains `AethexFlow AI`.
- Public `/api/ai-health` hides backend provider names and model slugs.
- Owner-authenticated `/api/ai-health` still exposes provider diagnostics for real debugging.
- AI backend defaults cleaned while preserving public AethexFlow identity.
- R8.7 Owner and Team panels retained in the package.
- Aethex Flow Studio v0.2 merged into `/downloads/Aethex_Flow_Studio_v0.2.zip`.
- Tools download card now points to Studio v0.2, not old v0.1.
- Uploaded memory engine TS/PY samples repaired and stored under `docs/examples/memory-engine/`.
- Netlify event/header compatibility fixed for public `/api/ai-config` and owner diagnostics in `/api/ai-health`.
- Live-check limitation documented in `docs/LIVE-CHECK-AND-R8-8-FIX-REPORT.md`.

## Verified locally

- `npm run check` PASS
- `npm run build` PASS
- `npm run verify:production` PASS
- `npm run qa:netlify-clean` PASS
- `npm run qa:functions` PASS: 49/49

## Not verified here

The build environment could not resolve/access `aethexflow.online`; live browser/API behavior must be checked from your browser or Netlify logs.
