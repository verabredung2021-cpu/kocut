# Contributing to KoCut

Thanks for your interest in KoCut.

KoCut is an early-stage open-source project for Korean video creators, editors, clinics, agencies,
interview channels, and small production teams. The goal is a local-first workflow for Korean
transcription, transcript-based cutting, and export to the editing tools people already use.

## Development setup

The repository keeps the Premiere extension and its backend under `kocut/`.

```bash
git clone https://github.com/verabredung2021-cpu/kocut.git
cd kocut/kocut

# Backend tests (ML calls are mocked; no GPU or model download needed)
python -m pip install --upgrade pip
pip install -r services/api/requirements-test.txt
python -m pytest

# Panel
cd apps/panel
npm install
npm test
npm run build
```

For the full runtime (real transcription, panel inside Premiere), follow the Quick start in the
[README](README.md).

## Good contribution areas

- Korean transcript editing UX (word selection, ripple delete safety, undo behaviour)
- Silence detection and preserved sound events (laughter, applause)
- Speaker diarization and multicam cut plans
- Caption track generation and KO/EN/JA subtitle splitting
- Windows CUDA / cuDNN setup documentation and diagnostics
- Panel accessibility, keyboard shortcuts, and error messages
- Example outputs and documentation
- Security review for file path handling, local API input, and subprocess calls

## Pull request checklist

Before opening a pull request:

- Run `python -m pytest` from `kocut/` and `npm test` from `kocut/apps/panel/`
- Keep changes focused
- Add or update tests when behaviour changes
- Update README, CHANGELOG, ROADMAP, or docs if behaviour changes
- Avoid committing private video, audio, patient/client data, API keys, or local machine paths

## Project direction

KoCut stays local-first. Optional AI/API features (subtitle splitting, translation, summaries, stock
search) may use a key you provide, but core media processing must work without a paid LLM API.
