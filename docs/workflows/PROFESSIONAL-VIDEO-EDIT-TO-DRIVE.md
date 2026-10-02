# Professional Video Edit → Google Drive Workflow

## Goal

A user chooses the source location, provides timestamp ranges plus optional edit instructions, and receives QA-passed Google Drive output links in AethexFlow Chat.

The workflow is **not tied to StreamYard**. StreamYard, Google Drive, Dropbox, client portals and other permitted sites are source locations. The current executable desktop adapter consumes a completed video downloaded through the paired Aethex browser.

## User flow

1. Open **Edit a video** from the AI home screen or Tools.
2. Download the intended source video in the paired Aethex browser from the user-chosen source.
3. In Chat, specify the exact source filename when more than one video is available.
4. Paste one or more timestamp ranges.
5. Add optional global or per-clip instructions.
6. A durable video render job is sent to Local Companion using only the source filename and edit specification; absolute local paths stay local.
7. Local Companion probes the source with FFprobe and renders each clip with FFmpeg.
8. Every output is validated before upload.
9. A one-use, account/session/target-bound Google Drive approval is issued per output.
10. Google Drive creates a resumable upload session.
11. The local bridge streams the rendered MP4 directly to Google Drive.
12. Chat returns the confirmed Drive file links.

## Input examples

```text
Source: interview-master.mp4
00:12 - 00:36
Hook | 01:05 - 01:42 | focus right zoom 1.2
02:10 - 02:44 | keep phone CTA arrow
Global: clean natural framing
Drive folder: Client Shorts
```

Each clip must be 180 seconds or shorter. A batch supports up to 30 clips.

## Professional output profile

- True 1080×1920 vertical output.
- H.264 High Profile / yuv420p.
- Quality-first x264 preset with CRF 17, capped rate control and Fast Start.
- AAC 48 kHz / 192 kbps when source audio exists.
- Loudness normalization targeting -14 LUFS / -1.5 dBTP.
- Lanczos scaling plus restrained sharpening.
- Source-aware 9:16 crop with left/center/right focus and controlled zoom.
- Duplicate blurred/dimmed background layer.
- Optional independent copied CTA/phone/arrow region when explicitly requested.
- Output QA checks for resolution, aspect ratio, duration, codec presence and minimum file size.

No output is reported as completed when QA fails.

## Source policy

The workflow never assumes StreamYard or the latest recording. If multiple local browser downloads exist and the user does not identify one unambiguously, Chat lists the candidates and asks for an exact source name.

The browser may be used to obtain the source from Drive, StreamYard, Dropbox, a client portal or another permitted location. Site-specific login, OTP, password and CAPTCHA remain human-controlled.

## Privacy and safety boundaries

- Browser credentials remain in the isolated local browser profile.
- Browser downloads are restricted to the account-bound Aethex downloads directory.
- Cloud render jobs receive filenames, not absolute local paths.
- Rendered media stays local until the explicitly approved Drive upload.
- Google Drive writes require a single-use approval token tied to account, session, action and target.
- Large MP4 bytes do not pass through Netlify; the local bridge streams directly to the Drive resumable upload URL.
- The local upload bridge accepts only MP4 files inside the Aethex output directory and only Google Drive upload URLs.

## Failure policy

Stop rather than guess when:

- the requested source is ambiguous,
- the source is missing or unreadable,
- a timestamp exceeds source duration,
- FFmpeg or FFprobe is missing,
- rendering fails,
- output QA fails,
- Drive is unavailable,
- a requested Drive folder is not visible,
- approval expires or does not match the target,
- Drive does not confirm upload or return a usable link.

Chat shows Drive links only after confirmed upload completion.
