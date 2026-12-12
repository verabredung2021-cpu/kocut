# KoCut v1.0.0 MVP

KoCut is a Premiere Pro CEP extension for transcript-based editing, built for Korean video
production workflows. This folder holds the extension and its local backend.

> The project overview, architecture, requirements and troubleshooting live in the
> [repository README](../README.md). This file is the short, app-level quick start.

## What this MVP does

1. Load the KoCut panel inside Premiere Pro.
2. Detect the active Premiere sequence.
3. Read audio clip metadata directly from the open timeline.
4. Send a sequence audio manifest to the local KoCut API.
5. Decode original source media directly in the backend without AME/WAV export.
6. Run faster-whisper and show a Korean transcript.
7. Select transcript words and attempt timeline ripple-delete on the active sequence.

## Important notes

- KoCut direct mode does **not** use Adobe Media Encoder or `.epr` WAV export for transcription.
- GPU mode requires a working CUDA 12 runtime with cuBLAS/cuDNN available to CTranslate2/faster-whisper.
- CPU mode works but can be slow on long clips.
- Ripple delete, captions, silence removal, multicam, highlights, nested sequences, retimed clips,
  audio effects, and transitions are still experimental.

## Quick start on Windows

Run these commands from this `kocut/` folder (the one containing `CSXS/` and `package.json`).

```powershell
cd apps\panel
npm install
npm run build

cd ..\..
node scripts\dev-setup.js

cd services\api
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 7860 --reload
```

Then restart Premiere Pro and open:

```text
Window > Extensions > KoCut
```

## Tests

```powershell
# Backend (from this folder; no GPU or model downloads needed)
python -m pip install -r services\api\requirements-test.txt
python -m pytest

# Panel
cd apps\panel
npm test
npm run build
```

## CPU fallback

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start_kocut_api_cpu.ps1
```

## GPU helper scripts

See `scripts/setup_kocut_gpu_cuda12_windows.ps1`, `scripts/start_kocut_api_gpu.ps1`, and
`scripts/diagnose_kocut_gpu_runtime.ps1`.

## Release roadmap

- v1.0.0: Premiere direct sequence transcription MVP
- v1.0.1: CUDA/GPU setup stabilization
- v1.1.0: transcript ripple-delete stabilization
- v1.2.0: captions and silence removal stabilization
