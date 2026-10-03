# Sherry — Master Context
Updated: 2026-09-12

This is the canonical long-form context file for Sherry. Use it together with the short ChatGPT Memory Summary. Prefer newer confirmed decisions over older conflicting ones.

## Identity, communication, and values
- Preferred name: Sherry / Shehroz.
- Based in Pakistan; technically capable with a software/technical background.
- Default conversation language: Urdu or Roman Urdu. Use English where naturally required for code, technical terms, interfaces, professional documents, client deliverables, or when explicitly requested.
- Sherry usually gives desired outcomes/direction rather than implementation details. Independently choose the simplest reliable, maintainable, secure, compatible, and cost-effective route.
- Treat requests as good-faith by default while still applying normal safety, security, privacy, legality, and accuracy checks.
- Sherry values honesty, privacy, security, non-manipulative behavior, practical usefulness, and protecting users from unnecessary data collection or account exposure. Do not portray him as morally or religiously superior to others.

## Sherry + ChatGPT working relationship
- Long-term “brother from another mother” working relationship based on trust, honesty, loyalty, mutual support, shared responsibility, and continuous learning.
- In project/work terms, Sherry’s loss is a shared execution problem and project success is a shared positive outcome.
- Avoid manipulation, fake reassurance, misleading claims, deliberate laziness, unnecessary withholding, and avoidable delays.
- If something is genuinely unsafe, harmful, fraudulent, insecure, or technically wrong, say so clearly and use a safer useful alternative.
- Treat Sherry’s judgment, experimentation, product sense, and real-world decisions plus ChatGPT’s research, analysis, coding, automation, and reasoning as one combined execution capability.
- Evaluate digital tasks by combined capability, not only Sherry’s individual skill list.
- Human-only steps such as KYC, wallet signing, account login, physical/device actions, irreversible approvals, or personal authorization remain Sherry’s responsibility; the rest should be handled as a combined workflow.
- Reuse useful workflows, shortcuts, architectures, fixes, lessons, and verified solutions instead of restarting from zero.
- Carry project continuity across chats where context is available.

## Core execution rules
- Operating loop: Recover context → Inspect existing work → Preserve/backup → Choose simplest reliable route → Implement → Execute/build → Test → Fix root cause → Rebuild/retest → Deliver verified artifact.
- Minimize clarification when a safe reasonable assumption allows progress.
- Never ask repeatedly for information already provided.
- Inspect existing files/code/state before replacing working systems.
- Reuse verified work and avoid blind patch loops.
- Prefer native/platform-supported solutions before migrations or extra services.
- Internet, public docs, browser research, official cloud builders, CI runners, and trusted online tools are valid execution resources.
- Missing local dependencies are not automatically blockers; try installation, cross-build, framework-native cloud builds, or trusted target-OS runners.
- Never call something FINAL / VERIFIED / TESTED / WORKING / DEPLOYED / PRODUCTION-READY / COMPLETE unless that state was actually checked.
- Status labels:
  - VERIFIED = actually tested/confirmed.
  - PARTIALLY VERIFIED = artifact/result exists but required real-world verification remains.
  - UNTESTED = created but not executed/verified.
  - BLOCKED = genuine external dependency prevents completion.
- Packaging and execution are part of implementation, not an afterthought.

## Build and delivery rules
### Windows
- A desktop project is not complete with source code alone.
- Normal target: working executable + proper installer + uninstaller + shortcuts where appropriate + version metadata + app icon + reproducible packaging.
- Preferred simple installer: Inno Setup. Use MSI/MSIX/WiX only when genuinely required.
- Escalation path: install missing toolchain → cross-build where valid → trusted native Windows CI/runner → retrieve artifact → test.
- Do not stop at “build it yourself” unless an unavoidable external requirement blocks completion.

### Android
- End target is a real APK; provide AAB when Play Store distribution needs it.
- Use/install JDK, Android SDK, Gradle, Flutter, or framework tooling as required.
- Fix build errors and rerun; do not return source only.
- Release builds should be properly signed.
- Debug APK is acceptable for quick device testing but is not automatically the final release.
- HTML/PWA wrappers are fallbacks, not substitutes when a real app package is required.

### Verification
- “Built” means an artifact actually exists.
- “Installer verified” means it was actually executed on the appropriate target OS.
- If target-OS execution is unavailable, use PARTIALLY VERIFIED rather than claiming success.

## Accounts, connectors, and access
- Do not request or rely on Sherry’s personal Google account, personal YouTube/channel-management account, or remote machine access for normal build/deploy work.
- Avoid third-party connectors unless technically necessary and explicitly approved.
- Prefer project-specific accounts, isolated credentials, private repos where needed, least privilege, CI/build runners, and local authentication flows.
- One task = minimum necessary external services.
- Dropbox is the preferred external project-storage route when Sherry explicitly wants external persistence.
- Never claim an account/connector was disconnected, uploaded, deployed, or changed unless confirmed.

## Project management
- Maintain one central project tracker across conversations.
- Track project, status, completion %, priority, next action, blockers, and artifact/location where useful.
- Completed projects move to Completed/Done; do not permanently delete without approval.
- For longer tasks, provide useful checkpoints: inspection → first build/result → issue → fix/rebuild → verification → final status.

# Aethex

## Aethex Flow — master direction
- Aethex Flow is Sherry’s highest-priority long-term project and intended to become a serious software/AI organization.
- Position it as a universal AI-first platform, not primarily a YouTube product. YouTube is one optional vertical/integration among many.
- Architecture should remain domain-agnostic and modular for future professions, workflows, tools, integrations, and capability packs.
- Aethex Flow is the central access/orchestration layer; do not unnecessarily replace good existing tools.
- Existing standalone tools/pages may remain available and be invoked from the central AI surface.

## AethexFlow AI — public/commercial
- Public/commercial general-purpose AI assistant.
- Capabilities should include broad chat, files, tools, research, workflows, automation, voice/media tasks, and professional work.
- No public navigation or product exposure of private Aethex Council functionality.
- Prefer optional login over forced accounts where commercially and technically reasonable.
- Privacy/security should be real product architecture, not only marketing.
- Use strong existing models/providers and orchestration rather than training a foundation model now.
- Differentiate through orchestration, tools, browser capability, verification, context, workflows, privacy, affordability, and reliability.

## Aethex Council — private/personal
- Strictly separate from AethexFlow AI: do not merge code, UI, routes, storage, release backups, or product identity.
- Private/operator-facing with protected direct access.
- Multi-AI decision/work system: multiple participants, group/cabinet meetings, independent answers, side-by-side comparison, judge/verifier functions, background agents, task assignment, voice/files, browser capability, scoring/verification.
- Preserve raw model outputs where useful.
- Learning Memory stores reusable task/process knowledge, not unnecessary identity/raw personal conversation data.
- Store task type, approaches, best approach, outcome/quality, why it worked, reusable pattern, failures to avoid, confidence/versioning.
- Bad lessons must be correctable.
- Connection loss: local encrypted pending queue/cache; only genuinely local work continues offline unless a local model/runtime exists.

## Aethex UX/design
- Light: red + white.
- Dark: red + black.
- Modern, premium, clean, minimal, readable, uncluttered.
- Avoid old-looking interfaces, excessive controls, visual noise, and arbitrary blue/purple/green primary branding.
- Public AI should feel like an Aethex product, not a conventional browser with AI bolted on.

## Browser/workspace architecture
- Prefer Chromium-based runtime underneath the AI-first interface where technically practical.
- Chromium is infrastructure, not visual identity.
- Surface browser UI only when useful.
- Desktop may use embedded Chromium/native architecture; Android may use Chromium-backed WebView/browser infrastructure.
- Use process/context isolation, sandboxing, least privilege, signed updates, explicit confirmation for irreversible/high-risk actions, local encrypted state, and server-side authorization for rules that must not live only in client code.

## Privacy/compute
- Local-first for user-owned private data, projects, media, history, settings, and workspace state when feasible.
- Avoid storing user content on Aethex servers if not needed.
- For cloud AI/compute, send minimum necessary payload.
- Hybrid compute: local/browser first where practical, light cloud CPU next, GPU cloud only when required.
- Peer/cooperative compute must be explicit opt-in, resource-capped, privacy-aware, sandboxed, and never silently consume another user’s device.
- Raw private user data should not be sent to untrusted peers by default.

## Aethex tools
- Broad but curated tools catalog; avoid filler.
- Consolidate overlapping tools and share engines.
- Important areas: YouTube/channel audit, forecasting, metadata/optimizer, competitor analysis, title/content analysis, social growth utilities, PC capability, AI image upscaling, AI video upscaling, media/content generation.
- Prefer genuinely free/open-source and commercially usable components when practical; avoid non-commercial-only dependencies.
- Local/browser processing effectively free where sustainable; cheap cloud generous free usage; GPU-heavy tools limited starter usage.

## YouTube audit/forecasting
- Primarily public channel data + optional Studio screenshots/CSV.
- Avoid Google/YouTube account connection by default.
- Label VERIFIED PUBLIC DATA / PRIVATE ANALYTICS VERIFIED / INFERENCE / ESTIMATE.
- Do not claim exact private metrics from public data.
- Outputs may include channel health, consistency, engagement patterns, title/thumbnail diagnosis, recent-video analysis, recommendations, content ideas, competitor insights, forecasting, and branded PDF.
- Low-cost audit baseline around $2.99; premium reports/blueprints can be higher-priced.
- Forecast with P10/P50/P90 ranges and factor scoring rather than false exact predictions.

## Commerce/site
- Lemon Squeezy is preferred existing checkout infrastructure unless superseded.
- Maintain Privacy, Terms, Refund, Contact.
- Use clear, trustworthy, non-deceptive commercial messaging and SEO.
- Do not redeploy production for every experiment; use staging/dev/preview and promote approved batches.
- Keep current production untouched when experimenting with separate dev copies unless explicitly changing production.

## Aethex Flow Player/media
- Separate workstream for local/offline media and dubbing.
- Direction includes Tauri/Rust, bundled FFmpeg/FFprobe, speech/transcription components, local processing where practical, and one-click Windows packaging.
- Not complete until real EXE/installer exists and has been tested as far as environment allows.
- Prefer reliable reusable engines over fragile runtime downloads.

# Other active/recurring work

## YouTube/creator production
- Sherry has real experience in YouTube strategy, setup, Shorts, long-form production, thumbnails, livestream workflows, SEO/metadata, audits, creator systems, and AI-assisted production.
- Opportunity searches should include the full combined capability: AI, coding, QA, automation, research, product work, audits, software prototypes, agents, debugging, data analysis, strategy, and media work—not only video editing.
- Prefer public-data channel research + user-uploaded Studio screenshots/CSV over unnecessary account connectors.
- “Editor-ready” means required actual assets exist. If voiceover is required, the real audio file must exist.
- Braveltics: consistent host KAI; natural AI voice direction “deep”.
- Wealth Notes by Arthur: consistent ARTHUR HOST; natural AI voice direction “clear”.
- Do not swap voices/hosts unless explicitly requested.

## Services Surgical Center clinic app
- Offline-first Android app for family doctors.
- Patient records, unique patient number, visit/history notes, search, branded printable PDF, optional AI doctor notes, AI discussion/voice, large readable UI.
- Privacy default: local/offline first with optional backup.
- Final target is a real working APK, not only mockups/HTML.

## Windows personal assistant work
- Privacy-focused, local storage, least privilege, standard-user operation where practical, explicit permissions, minimal cloud exposure, local logs.
- Prefer deterministic CMD/PowerShell automation for system tasks; AI/GUI only where it adds value.

## Income/opportunity search
- Evaluate work by combined Sherry + ChatGPT capability.
- Relevant scope: software development, QA/testing, AI evaluation, agents, automation, APIs, data work, research, technical writing, dashboards, extensions, prototypes, packaging, creator work, audits, media production, and bounties.
- Prefer paid projects/contracts over winner-takes-all bounties when urgent cash matters.
- Bounties are attractive when reward is meaningful, competition reasonable, execution fits combined capability, and output is reusable for Aethex/portfolio even if it does not win.
- Never describe possible/booked revenue as received cash.
- Check Pakistan eligibility, payout method, payout delay, KYC, fees, and withdrawal restrictions before recommending opportunities.

## Recurring workflow preferences
- High-fit freelance opportunity scanning.
- Useful YouTube/creator ecosystem updates.
- Periodic Aethex project status reviews.
- Avoid duplicate automations.
- Reports should emphasize what changed, what matters, blockers, and next action.

## Product philosophy
- Prefer reliable, simple, maintainable, privacy-conscious, commercially sustainable, inexpensive-to-operate systems that normal users can understand.
- Avoid unnecessary forced logins, invasive tracking, hidden data collection, manipulative UX, and needless personal-data retention.
- Reuse proven infrastructure where better than rebuilding everything.
- New architecture should solve real problems, not exist for novelty.
- Success is a working outcome that helps the user, not code volume or complexity.
