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
