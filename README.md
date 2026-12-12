# KoCut — Korean video auto-cut assistant

[![CI](https://github.com/verabredung2021-cpu/kocut/actions/workflows/ci.yml/badge.svg)](https://github.com/verabredung2021-cpu/kocut/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

KoCut is a local-first assistant for Korean talking-head video: it transcribes a Premiere Pro
sequence, shows the transcript as editable words, and turns the edits you make in the transcript
into real ripple cuts and caption tracks on the timeline. Silence detection, multicam planning,
highlight scoring and image clean-up sit alongside it as rough-cut helpers.

Everything runs on your own machine against a local FastAPI backend. No media is uploaded to a
third-party service, and the core workflow does not require a paid LLM API.

> 한국어 요약은 [아래](#한국어-요약)에 있습니다.

## Status — v1.0.0 MVP

v1.0.0 is the first MVP of the Premiere-panel architecture. The stable path is:

1. Load the KoCut panel inside Premiere Pro.
2. Detect the active sequence.
3. Read the audio clip metadata from the open timeline.
4. Send the sequence audio manifest to the local KoCut API.
5. Decode the original source media in the backend (no Adobe Media Encoder, no `.epr` / WAV export).
6. Transcribe with faster-whisper and show a Korean transcript.
7. Select transcript words and ripple-delete them on the active sequence.

Ripple delete, captions, silence removal, multicam, highlights, nested sequences, retimed clips,
audio effects and transitions are **experimental** — try them on a copy of the sequence first.

The project began as a standalone Python CLI (v0.2 – v0.9, documented in
[CHANGELOG.md](CHANGELOG.md)). The v1.0.0 code tree is the Premiere CEP panel and its backend; the
old CLI entry point is no longer part of this repository.

## Features

| Area | What it does | Status |
| --- | --- | --- |
| Direct sequence transcription | Reads sequence audio clips, decodes source media, runs faster-whisper (`large-v3` / `turbo`) with Korean pinned | MVP |
| Transcript editing | Word-level view; hover seeks the playhead, drag-select + Delete ripple-deletes on the timeline | MVP |
| Captions | Builds a Premiere caption track from split subtitle lines, with KO/EN/JA target languages | Experimental |
| Silence removal | Silero VAD (or WebRTC VAD fallback) with padding and preserved laughter/applause ranges | Experimental |
| Multicam | pyannote diarization → speaker-to-track mapping → cut plan | Experimental |
| Highlights | Scores candidate segments by audio/lexical signals | Experimental |
| Image tools | Background removal (rembg), upscale (Real-ESRGAN), inpaint/outpaint | Experimental |
| Stock search | Pexels photos/videos and Giphy GIFs through one endpoint | Experimental |

## Repository layout

```
.
├── kocut/                     # the Premiere CEP extension and its backend
│   ├── CSXS/manifest.xml      # CEP manifest (bundle com.kocut, host PPRO 24+)
│   ├── apps/
│   │   ├── panel/             # React + Vite panel UI (built to apps/panel/dist)
│   │   └── jsx/               # ExtendScript host code (sequence, ripple delete, captions)
│   ├── services/api/          # FastAPI + ML backend (transcribe, silence, multicam, image, …)
│   ├── electron/              # optional tray shell that boots the backend
│   ├── scripts/               # dev setup + Windows CUDA/GPU helper scripts
│   ├── tests/backend/         # pytest suite for the backend
│   └── docs/qa_checklist.md   # manual QA script for the panel
├── docs/                      # development notes, release checklist, security notes, examples
└── .github/                   # CI, issue templates, PR template
```

## Requirements

- **Premiere Pro 24.0 or newer** (CEP 11; the manifest accepts `PPRO [24.0,99.9]`).
- **Windows 10/11** for the supported setup path. The helper scripts are PowerShell; macOS works in
  principle but is not validated.
- **Python 3.11 or 3.12** for the backend.
- **Node.js 20+** to build the panel.
- Optional: an NVIDIA GPU with a working CUDA 12 runtime (cuBLAS / cuDNN) for faster transcription.
  CPU mode works and is slower.

## Quick start (Windows)

```powershell
git clone https://github.com/verabredung2021-cpu/kocut.git
cd kocut\kocut

# 1. Build the panel (React → apps\panel\dist)
cd apps\panel
npm install
npm run build
cd ..\..

# 2. Link the extension into Premiere's CEP extensions folder
node scripts\dev-setup.js

# 3. Install and start the backend
cd services\api
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 7860 --reload
```

Restart Premiere Pro, then open **Window → Extensions → KoCut**.

The panel talks to `http://127.0.0.1:7860`. A green dot in the panel header means the backend
answered, and the active sequence name appears next to it.

### CPU-only backend

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start_kocut_api_cpu.ps1
```

### GPU backend

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup_kocut_gpu_cuda12_windows.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\start_kocut_api_gpu.ps1
```

If transcription fails with `cublas64_12.dll` / cuDNN errors, run
`scripts\diagnose_kocut_gpu_runtime.ps1` and fall back to the CPU script until the runtime is fixed.

## Configuration

The backend reads `KOCUT_*` environment variables (see `kocut/services/api/app/config.py`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `KOCUT_PORT` | `7860` | Port the API binds to |
| `KOCUT_USE_GPU` / `KOCUT_DEVICE` | `true` / `cuda` | Transcription device |
| `KOCUT_WHISPER_MODEL` | `large-v3` | Default Whisper model |
| `KOCUT_OUTPUT_DIR` | `~/.kocut/outputs` | Intermediate outputs |
| `KOCUT_CACHE_DIR` | `~/.kocut/cache` | Logs and cache |
| `KOCUT_MODEL_DIR` | `~/.kocut/models` | Downloaded model weights |
| `KOCUT_ANTHROPIC_API_KEY` | — | Optional; subtitle splitting/translation/summaries |
| `KOCUT_PEXELS_API_KEY`, `KOCUT_GIPHY_API_KEY` | — | Optional; stock search |

API keys can also be stored in the OS keyring through **Settings** in the panel (service name
`kocut`). Never commit keys, and never paste them into an issue.

Large models are fetched on first use: Whisper `large-v3` is about 3.1 GB and `turbo` about 1.6 GB.
Optional models (Real-ESRGAN, pyannote, YAMNet) are downloaded on demand via
`POST /models/download` or the panel's model manager.

## API surface

The backend exposes (all under `http://127.0.0.1:7860`):

```
GET  /health                    POST /transcribe
GET  /logs                      POST /transcribe/sequence
POST /settings                  POST /transcribe/split-subs
DELETE /cache/clear             POST /transcribe/translate
GET  /models                    POST /silence/detect
POST /models/download           POST /multicam/diarize
POST /multicam/plan             POST /highlights/extract
POST /image/rembg               POST /image/upscale
POST /image/inpaint             POST /image/outpaint
GET  /stock/search              WS   /ws
```

Interactive docs are available at `http://127.0.0.1:7860/docs` while the server runs.

## Tests and CI

Backend (no GPU, no model downloads — ML calls are mocked):

```bash
cd kocut
python -m pip install -r services/api/requirements-test.txt
python -m pytest
```

Panel (type-check, build, unit tests):

```bash
cd kocut/apps/panel
npm install
npm test
npm run build
```

CI (`.github/workflows/ci.yml`) runs three jobs on every push to `main` and on every pull request:
`Python tests`, `Panel build` and `Panel tests`.

## Editing exports

The v1.0.0 panel applies edits directly on the Premiere timeline. For teams that still want files,
the earlier pipeline's export formats (SRT, CMX3600 EDL, FCPXML, Premiere FCP7 XML, JSON) are
described in [docs/examples](docs/examples) — treat those as format references, not as output of
the current panel.

## Roadmap

See [ROADMAP.md](ROADMAP.md). Short version:

- v1.0.0 — Premiere direct sequence transcription MVP ✅
- v1.0.x — CUDA/GPU setup stabilization, crash reports, docs
- v1.1.0 — transcript ripple-delete stabilization
- v1.2.0 — captions and silence removal stabilization

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) first, and never attach private footage, patient or client
media, API keys, or machine-specific paths.

Security reports: see [SECURITY.md](SECURITY.md). Support and question routing: [SUPPORT.md](SUPPORT.md).

## License

MIT — see [LICENSE](LICENSE).

KoCut builds on other open-source work: faster-whisper (MIT), CTranslate2 (MIT), Silero VAD (MIT),
pyannote.audio (MIT), FastAPI (MIT), React (MIT), Vite (MIT), rembg (MIT), Real-ESRGAN (BSD-3).
Whisper models are released by OpenAI under MIT.

---

## 한국어 요약

KoCut은 한국어 영상의 초벌 편집을 돕는 로컬 도구입니다. Premiere Pro 패널에서 현재 시퀀스를 읽어
음성을 전사하고, 단어 단위 자막 화면에서 지우고 싶은 말을 골라 Delete를 누르면 타임라인에 실제
리플 삭제가 적용됩니다. 무음 제거, 멀티캠 컷 계획, 하이라이트 후보, 이미지 보정 기능도 함께
들어 있습니다.

- 미디어는 외부로 전송되지 않고, 전사는 내 PC의 faster-whisper로 처리됩니다(무료 LLM API 불필요).
- v1.0.0은 "시퀀스 직접 전사" 경로가 안정 단계이고, 그 외 기능은 실험 단계입니다. 중요한
  시퀀스는 복사본에서 먼저 시험해 보세요.
- 설치: `kocut\apps\panel`에서 `npm install && npm run build` → `node scripts\dev-setup.js` →
  `kocut\services\api`에서 `pip install -r requirements.txt` → `uvicorn app.main:app --port 7860`.
  이후 Premiere를 재시작하고 **Window → Extensions → KoCut**을 엽니다.
- 자세한 설치·문제 해결은 위 영문 본문과 [CONTRIBUTING.md](CONTRIBUTING.md)를 참고하세요.
