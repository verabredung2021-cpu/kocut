# KoCut Roadmap

KoCut is a local-first assistant for Korean talking-head video editing. Core media processing works
without a paid LLM API; optional AI features use a key the user provides.

The v1.0.0 architecture is a Premiere Pro CEP panel plus a local FastAPI backend. The v0.x standalone
Python CLI was retired in v1.0.0.

## v1.0.0 — Premiere direct sequence transcription (done)

- ✅ Panel loads inside Premiere Pro and detects the active sequence
- ✅ Sequence audio manifest → direct source-media decode (no AME, no WAV export)
- ✅ Korean transcription with faster-whisper, word-level timestamps
- ✅ Word selection and ripple delete on the active sequence

## v1.0.x — Stabilization

- CUDA/GPU setup stabilization and clearer diagnostics on Windows
- Crash reporting and log export from the panel
- Setup documentation for clean machines (Python, Node, FFmpeg, CUDA)
- Safer defaults around destructive timeline edits (confirmation, undo guidance)
- More backend test coverage for route validation and error paths

## v1.1.0 — Transcript editing

- Ripple-delete stabilization across nested sequences, retimed clips, and audio effects
- Transcript persistence per sequence and project
- Word-level confidence review workflow (low-confidence words surfaced for checking)
- Keyboard-driven navigation of the transcript

## v1.2.0 — Captions and silence

- Caption track generation stabilization (styling, safe areas, multi-language tracks)
- Subtitle splitting quality tuning for Korean breath units
- Silence removal workflow: preview, per-cut review, preserved sound events
- Batch analysis of multiple sequences

## v1.3.0 and later

- Multicam cut plans with per-speaker confidence
- Highlight extraction with editable scoring weights
- Image tools (background removal, upscale, inpaint) integrated into the timeline flow
- Project-level configuration files
- Benchmark examples for Korean editing workflows
- Packaging: signed installer, auto-update channel

## Out of scope (for now)

- Cloud rendering or uploading user media
- Automatic publishing to YouTube or other platforms
- Model training or fine-tuning services
