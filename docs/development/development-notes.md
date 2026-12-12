# Development Notes

This document tracks implementation notes and maintainer priorities.

## Current focus (v1.0.x)

- Keep the transcription workflow local-first
- Improve Korean editing rules (filler words, breath units, retakes)
- Keep the panel's timeline edits predictable and easy to explain
- Avoid committing private media or machine-specific paths
- Improve test coverage before adding complex features

## Architecture notes

- The CEP panel (`kocut/apps/panel`) is a React/Vite app built to `apps/panel/dist`. CEP loads
  `dist/index.html` over `file://`, so `vite.config.ts` uses `base: './'`.
- All Premiere interaction goes through ExtendScript in `kocut/apps/jsx`, called from the panel
  through `src/lib/jsx-bridge.ts`. There is no direct DOM access to the host from React.
- The backend (`kocut/services/api`) is a FastAPI app on `127.0.0.1:7860`. Routes stay thin; ML
  modules live under `app/ml`, LLM helpers under `app/llm`.
- Heavy ML imports are deliberately lazy (inside loader functions) so that the API — and the test
  suite — can be imported without torch/faster-whisper installed.
- Tests under `kocut/tests/backend` mock every model call; they must stay runnable on a CPU-only
  runner with `services/api/requirements-test.txt`.

## Safety notes

Areas that need careful review:

- User-provided input paths and output directories
- Destructive timeline edits (ripple delete, caption track creation) — always confirm and document
  what cannot be undone
- Temporary file handling and cache cleanup
- FFmpeg and other subprocess execution
- Local API input validation and the loopback binding
- API key handling (OS keyring or `KOCUT_*` environment variables only)
