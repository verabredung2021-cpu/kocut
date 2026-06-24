# KoCut v1.0.0 MVP

KoCut is a Premiere Pro CEP extension for transcript-based editing, built for Korean video production workflows.

## Current MVP status

This v1.0.0 MVP focuses on the first successful pipeline:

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
- Ripple delete, captions, silence removal, multicam, highlights, nested sequences, retimed clips, audio effects, and transitions are still experimental.

## Quick start on Windows

```powershell
cd C:\path	o\kocut

cd apps\panel
npm install
npm run build

cd ..\..
node scripts\dev-setup.js

cd servicespi
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 7860 --reload
```

Then restart Premiere Pro and open:

```text
Window > Extensions > KoCut
```

## CPU fallback

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start_kocut_api_cpu.ps1
```

## GPU helper scripts

See `scripts/setup_kocut_gpu_cuda12_windows.ps1`, `scripts/start_kocut_api_gpu.ps1`, and `scripts/diagnose_kocut_gpu_runtime.ps1`.

## Release roadmap

- v1.0.0: Premiere direct sequence transcription MVP
- v1.0.1: CUDA/GPU setup stabilization
- v1.1.0: transcript ripple-delete stabilization
- v1.2.0: captions and silence removal stabilization
