# AethexFlow AI Mini — local companion (integrated release)

This local companion lives alongside the original public Netlify site. Read `../README-START-HERE-2026-09-20.md` first.

Includes an actually trained small intent classifier, bounded browser action router, user-confirmed clicks, multilingual voice via browser when supported, local TXT/MD retrieval and human-approval skill memory. Four named-site search recipes added. General free local AI requires running `model/SETUP-REAL-MODEL.bat` first (Ollama and Internet).

**Critical:** The Qwen3.5-0.8B GGUF is NOT in the ZIP. `model/SETUP-REAL-MODEL.ps1` downloads the 418 MB licensed checkpoint and verifies its publisher SHA256 before importing. Configuring an upstream model with a system prompt is not fine-tuning. Public Netlify site does not automatically use your PC inference.

Run `npm test` for local tests. Voice and owner's Windows Ollama/Chromium integration remain untested. No PDF/DOCX/audio transcription in this local companion. No Council code. The 302 task recipes are instructions, not working independent automations.

## Research library update
27 AhleSunnatPak paper title records are bundled, searchable in local UI and APIs. Downloaded PDFs are NOT in release. Run `../RUN-RESEARCH-SYNC.bat` to try owner-local site download + page extraction; see `../README-RESEARCH-LIBRARY.md`. This does not fine-tune model weights.

## Local essentials

- Start on Windows with `START-AETHEXFLOW-LOCAL.bat` (Node.js 22+, FFmpeg and FFprobe required for video).
- Local AI chat uses `aethexflow-mini` in Ollama when installed.
- Conversation context is browser-session local and limited to recent turns; it is not written to the server data directory.
- Deterministic calculator and device-local date/time are handled without asking the language model to guess.
- TXT/MD documents remain local reference material.
- Owner-authored instructions are saved as candidates and become reusable skills only after explicit approval.
- Direct local video Shorts rendering accepts a full local media path + timestamps and writes verified outputs under `~/AethexFlow/outputs`.

These features improve local usefulness; they do not fine-tune the Qwen foundation weights.

### Model selector

The local UI lists Ollama models already installed on the machine. `aethexflow-mini` remains the default, but the operator can select a stronger installed model for better reasoning; the same server-side Aethex operating policy is still supplied. Model capability depends on the selected model and hardware and is not claimed as fine-tuning.
