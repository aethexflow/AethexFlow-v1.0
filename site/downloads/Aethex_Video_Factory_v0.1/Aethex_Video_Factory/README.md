# Aethex Video Factory

Local-first automated YouTube production engine for finance/wealth explainer channels.

## What it does
1. Scans current Google News + Google Trends + recent YouTube search signals.
2. Suggests 5 distinct video opportunities.
3. Lets you choose a target length from **30 seconds to 30 minutes**.
4. Writes a retention-focused script locally with Ollama/Qwen.
5. Converts narration to speech with Kokoro (Windows SAPI fallback).
6. Builds 1080p long-form video scenes with text, finance-style motion layouts, optional presenter/character, and optional Wikimedia Commons visuals.
7. Creates **2 or 3 vertical Shorts** automatically.
8. Saves the script, scene plan, voice, video, Shorts, metadata, and media credits in one output folder.

## Windows
Run:
- `SETUP_WINDOWS.bat` once
- then `RUN_WINDOWS.bat`

The setup uses `winget` for Python, FFmpeg and Ollama where needed, creates a local virtual environment, installs Python dependencies, and downloads `qwen3:4b`.

## Important production notes
- This is a **local/free software stack**, but internet access is still used for trend/news discovery and optional Commons imagery.
- YouTube search discovery via yt-dlp can occasionally break when YouTube changes its site. Google News/Trends remain fallback sources.
- For finance content, any `[VERIFY CURRENT DATA]` markers must be checked before publication.
- Wikimedia media credits are saved to `media_credits.json`.
- For best character results, upload a transparent PNG presenter.
- The current presenter mode is an animated visual presence, not full lip-sync. Lip-sync can be added later as an optional heavier local module.
