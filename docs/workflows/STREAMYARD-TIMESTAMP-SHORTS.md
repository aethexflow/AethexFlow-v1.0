# StreamYard Timestamp Shorts Workflow

## Goal

One-time setup, then routine use requires only timestamp ranges.

Pipeline:

1. Paired Local Browser Bridge opens the signed-in StreamYard profile.
2. It navigates to the StreamYard Library and safely selects the latest recording.
3. It downloads the Cloud Video to the isolated Aethex downloads directory.
4. A durable render job is created with only the downloaded filename and timestamp ranges; full local paths are not sent to the cloud.
5. Local Companion resolves the source file and uses FFmpeg to render true 1080x1920 MP4 Shorts.
6. The 16:9 StreamYard source is re-composed as layers:
   - blurred/dimmed duplicate background,
   - primary talking-head/content crop,
   - separately cropped CTA/phone/arrow region,
   - protected vertical safe areas.
7. The browser requests a one-use, account-bound Google Drive write approval.
8. The server creates a Google Drive resumable upload session.
9. The local bridge streams each rendered MP4 directly from the local Aethex output directory to Google Drive.
10. The UI reports success only after Drive confirms the upload.

## Timestamp input

Supported examples:

```text
00:12 - 00:36
01:05 - 01:42
Hook | 02:10 - 02:44
```

Each clip must be 180 seconds or shorter. A batch supports up to 30 clips.

## One-time setup

- Pair the Aethex Local Browser Bridge.
- Sign in to StreamYard in the isolated Aethex browser profile.
- Connect Google Drive in AethexFlow.
- Run Local Companion with FFmpeg available on PATH.
- Optionally save a Drive destination folder in the Shorts workflow panel.

After setup, the normal input is only the timestamp batch.

## Safety / privacy boundaries

- StreamYard credentials remain in the isolated local browser profile.
- Password/OTP/CAPTCHA fields are never automated.
- Browser downloads are restricted to the Aethex profile download directory.
- The cloud render job receives a filename, not the user's absolute local path.
- Connector writes require a server-issued, single-use, account/session/target-bound approval token.
- The rendered video does not pass through Netlify. Google Drive upload is direct from the local bridge using a short-lived resumable upload URL.
- The local upload bridge only permits MP4 files inside the Aethex output directory and only Google Drive resumable upload URLs.

## Failure policy

The workflow stops instead of silently using stale or ambiguous data when:

- StreamYard Library or the latest recording cannot be identified safely.
- human verification is required,
- the Cloud Video download cannot be identified,
- FFmpeg is missing or rendering fails,
- the Drive connector is unavailable,
- a configured Drive folder cannot be found,
- the one-use approval is invalid/expired,
- Google Drive does not confirm the upload.

No success state is shown until the final Drive response is received.
