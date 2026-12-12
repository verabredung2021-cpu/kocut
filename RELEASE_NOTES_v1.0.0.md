# KoCut v1.0.0 — Premiere direct sequence transcription MVP

KoCut v1.0.0 is the first MVP of the Premiere Pro CEP architecture: instead of exporting WAV files
and running a separate CLI, the panel inside Premiere reads the active sequence and the local backend
decodes the original source media directly.

## Highlights

- **Direct sequence transcription** — the panel reads audio clip metadata from the open timeline,
  sends a sequence audio manifest to the local API, and the backend decodes source media without
  Adobe Media Encoder or `.epr` WAV export.
- **Korean transcription** — faster-whisper (`large-v3`, `turbo`) with Korean pinned and
  word-level timestamps, CPU or CUDA 12 GPU.
- **Transcript-based cutting** — word view in the panel; hover seeks the playhead, drag-select and
  Delete ripple-delete the selected range on the active sequence.
- **Local-first** — the FastAPI backend runs on `127.0.0.1:7860`; no media leaves the machine and
  the core workflow needs no paid LLM API.
- **Experimental helpers in the same panel** — caption tracks, silence detection (Silero VAD),
  multicam planning (pyannote), highlight scoring, image tools and stock search.

## Requirements

- Premiere Pro 24.0+ (CEP 11), Windows 10/11 for the supported setup path
- Python 3.11 / 3.12 for the backend, Node.js 20+ to build the panel
- Optional NVIDIA GPU with CUDA 12 (cuBLAS/cuDNN) for faster transcription

## Known limitations

- Ripple delete, captions, silence removal, multicam, highlights and image tools are experimental —
  test on a copy of the sequence.
- Nested sequences, retimed clips, audio effects and transitions are not fully handled yet.
- GPU setup on Windows still needs manual CUDA runtime checks; CPU mode is slower but reliable.

## Notes

- The v0.x standalone Python CLI (subtitle generation, EDL/FCPXML export, Gradio GUI) is retired in
  this release; its tags and notes remain on GitHub for reference.
