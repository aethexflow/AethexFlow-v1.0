# AethexFlow AI Mini — local companion (integrated release)

This local companion lives alongside the original public Netlify site. Read `../README-START-HERE-2026-09-20.md` first.

Includes an actually trained small intent classifier, bounded browser action router, user-confirmed clicks, multilingual voice via browser when supported, local TXT/MD retrieval and human-approval skill memory. Four named-site search recipes added. General free local AI requires running `model/SETUP-REAL-MODEL.bat` first (Ollama and Internet).

**Critical:** The Qwen3.5-0.8B GGUF is NOT in the ZIP. `model/SETUP-REAL-MODEL.ps1` downloads the 418 MB licensed checkpoint and verifies its publisher SHA256 before importing. Configuring an upstream model with a system prompt is not fine-tuning. Public Netlify site does not automatically use your PC inference.

Run `npm test` for local tests. Voice and owner's Windows Ollama/Chromium integration remain untested. No PDF/DOCX/audio transcription in this local companion. No Council code. The 302 task recipes are instructions, not working independent automations.

## Research library update
27 AhleSunnatPak paper title records are bundled, searchable in local UI and APIs. Downloaded PDFs are NOT in release. Run `../RUN-RESEARCH-SYNC.bat` to try owner-local site download + page extraction; see `../README-RESEARCH-LIBRARY.md`. This does not fine-tune model weights.
