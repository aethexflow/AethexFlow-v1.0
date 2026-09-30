# Live Check and R8.8 Fix Report

Generated: 2026-09-30T10:50:00Z

## Live check

Attempted from the build environment:

- `https://aethexflow.online`
- `https://aethexflow.online/api/ai-health`
- `https://aethexflow.online/api/ai-config`
- `https://aethexflow.online/api/ops/status`
- `https://aethexflow.online/api/team/feed`

Result: this environment could not resolve/access the domain, so browser/live behavior is **not verified** here. Do not treat Netlify deploy metadata as proof of UI correctness.

## Fixes in this update

- Public/default AI identity stays `AethexFlow AI`.
- `/api/ai-health` no longer exposes backend provider names publicly; owner-authenticated view can still see route diagnostics.
- AI backend defaults were cleaned to avoid dead/fantasy model slugs while keeping backend names hidden from public users.
- Owner/team panels from R8.7 remain packaged: Live Ops, Fix Center, Script Manager, Train AI, Council bridge, Owner AI, Team Console, Team Feed, Tool Builder, Design Console, Connector lights, Private Tool links.
- Aethex Flow Studio v0.2 replaces the old v0.1 download link and is included at `/downloads/Aethex_Flow_Studio_v0.2.zip`.
- Memory engine sample TS/PY files were added under `docs/examples/memory-engine/` with syntax fixes.
- Netlify event/header compatibility fixed so public `/api/ai-config` does not crash when owner-auth helper expects `headers.get()`, and `/api/ai-health` owner diagnostics can read cookie headers reliably.

## Manual browser checks after deploy

1. Open `/api/ai-config` as a logged-out user; confirm identity/default routing says `AethexFlow AI` and provider/model visibility is hidden.
2. Open `/api/ai-health` as a logged-out user; confirm it says `service: AethexFlow AI` and does not reveal backend provider names.
3. Open Owner Command Center; confirm Live Ops, Fix Center, Script Manager, Train AI, Council, Owner AI, connector lights and design console are visible.
4. Open Team Panel; confirm workspace, members, tools, feed, Team AI, connector lights, design console and private tool links are visible.
5. Open Tools → Video Factory/Studio; confirm the v0.2 download points to `/downloads/Aethex_Flow_Studio_v0.2.zip`.
