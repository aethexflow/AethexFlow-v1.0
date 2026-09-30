# AethexFlow Local Browser Bridge

This optional local component lets the AethexFlow AI web workspace control a dedicated Chrome/Edge/Chromium profile through the Chrome DevTools Protocol.

Security properties:
- Listens only on `127.0.0.1:47321`.
- Prints a fresh one-time pairing token each launch.
- Locks the session to the paired web origin.
- Redacts password/token-like inputs from snapshots.
- High-impact clicks require confirmation.
- No shell, general filesystem, desktop-screen, or silent microphone access.

Windows: run `START-BRIDGE.bat`, then paste the shown pairing token in AethexFlow AI -> Connectors & Extensions -> Local Browser Bridge.

## Internal viewport mode (2026-09-23)

The launch scripts start **headless Chromium** by default. After pairing, the AethexFlow Browser view renders authenticated Chromium page screenshots *inside* the workspace. URL navigation, page tabs, screenshot clicks, scrolling, and user-entered text are sent only to the loopback bridge. Password input can be hidden in the Aethex control. AI is not given typed secrets. High-impact page clicks require separate confirmation. This is screenshot-based interaction, **not a seamless native WebView**, browser video streaming, or a production-hosted browser service. Some DRM, popup, WebAuthn and CAPTCHA flows are not supported.

For debugging, advanced desktop users can explicitly start with `AETHEX_HEADLESS=0` to use a visible Chrome/Edge window instead; the normal UI has no external-tab button. Phone-only users require a separate, authenticated remote Chromium runtime; static Netlify hosting cannot supply one. Never expose the loopback bridge or its CDP port to the Internet.
