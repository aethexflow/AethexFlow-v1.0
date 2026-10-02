# Cloudflare production requirements

AethexFlow's public application is deployed to Cloudflare Pages in advanced mode.

## Build
- Build command: `npm run build:cloudflare`
- Output directory: `dist`
- Advanced-mode worker: `dist/_worker.js`

## Required Cloudflare project configuration
1. Bind **Workers AI** as `AI`. Chat and image generation report unavailable rather than pretending to work when this binding is missing.
2. Set `AETHEX_OWNER_EMAIL` to the email of the signed-in AethexFlow account authorized for the private Owner Workspace.
3. Keep the custom domain `aethexflow.online` attached to the production Pages project.

## GitHub manual production gate
Repository secrets:
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN` with Pages write permission

Repository variable:
- `CLOUDFLARE_PAGES_PROJECT` = the existing Cloudflare Pages project name

Run **AethexFlow Cloudflare Deploy Gate** and enter `PUBLISH-AETHEXFLOW` only after Phase 1 QA passes.

## Data services
The browser-facing API uses Supabase Auth and RLS-protected tables. Only the Supabase publishable key is bundled in the Worker. Service-role credentials must not be placed in frontend or Worker source.

## Verification after deploy
Check:
- `/__aethex_cf_gateway_health`
- `/api/health`
- Account signup/sign-in
- Chat response
- Image generation and reference-image edit
- Tools catalog + Website Health
- Team workspace
- Automation draft create/list/delete
- Library sync
- Owner Workspace after `AETHEX_OWNER_EMAIL` is configured
