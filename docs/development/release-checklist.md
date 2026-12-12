# Release Checklist

Use this checklist before publishing a new KoCut release.

## Code

- [ ] `python -m pytest` passes from `kocut/`
- [ ] `npm test` passes from `kocut/apps/panel/`
- [ ] `npm run build` passes from `kocut/`
- [ ] CI is green on `main` for the release commit
- [ ] Version bumped in `kocut/CSXS/manifest.xml`, `kocut/package.json`, `kocut/apps/panel/package.json`

## Manual checks

- [ ] Panel loads in Premiere Pro (`Window > Extensions > KoCut`)
- [ ] Active sequence is detected and the header shows the sequence name
- [ ] Transcription runs end to end on a short Korean sequence (CPU and GPU if available)
- [ ] Word selection and ripple delete behave on a copy of a sequence
- [ ] Caption track creation if changed
- [ ] Silence detection if changed
- [ ] File path handling reviewed for new inputs

## Docs and release

- [ ] README updated if behavior changed
- [ ] CHANGELOG updated
- [ ] ROADMAP updated
- [ ] Tag created and pushed
- [ ] GitHub Release published with notes
