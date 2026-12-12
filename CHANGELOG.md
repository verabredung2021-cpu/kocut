# Changelog

All notable changes to KoCut are recorded here. The project uses semantic versioning.

## Unreleased — repository maintenance

- Restored the repository landing page and open-source maintenance files that were removed in the
  v1.0.0 import: `README.md`, `LICENSE` (MIT), `CONTRIBUTING.md`, `SECURITY.md`, `ROADMAP.md`,
  `CODE_OF_CONDUCT.md`, `SUPPORT.md`, `MAINTAINERS.md`, issue templates, pull request template,
  `docs/development/*` and `docs/examples/*`, all updated for the `kocut/` layout.
- Moved the CI workflow back to `.github/workflows/ci.yml` so GitHub Actions actually runs it, and
  pointed it at the current tree: Python tests (3.11 and 3.12), panel build, panel tests.
- Replaced the `manual-smoke.yml` workflow, which validated a `pyproject.toml` that no longer exists.
- Added `kocut/services/api/requirements-test.txt`, the CPU-only dependency set the backend tests
  need (no torch/faster-whisper/pyannote download in CI).
- Backend: `ml/vad.py` now imports `torch` lazily, so the API and its tests can be imported without
  a PyTorch install.
- Backend: `llm/split_subs.py` returns an empty list for empty input instead of creating an
  Anthropic client.
- Panel: fixed a duplicate `SPEAKER_COLORS` declaration that broke `tsc` and the panel build.
- Panel: added the missing `jsdom` dev dependency so `npm test` can run, and bound the Vite dev
  server to `127.0.0.1` explicitly.
- Panel: refreshed the `TranscribePanel` and `jsx-bridge` tests against the current direct-sequence
  implementation (27 tests passing).
- Added root `.gitignore` and ignored the generated `apps/panel/dist` bundle.

## v1.0.0 MVP

- Released KoCut v1.0.0 MVP: Premiere Pro CEP panel with direct sequence transcription, word-level
  transcript editing and ripple delete on the active sequence.
- Updated the public repository from kocut-v1.0.0-mvp-latest.zip.
- Version bumped to 1.0.0 across the CEP manifest, the extension package and the panel package.

## v0.9.1 and earlier

The v0.2 – v0.9 releases were a standalone Python CLI (subtitle generation, silence/filler/retake
detection, SRT/EDL/FCPXML export, Gradio GUI). That entry point is no longer part of this
repository; the release tags and their notes remain on GitHub for reference.
