# Maintainers

KoCut is currently maintained by:

- @verabredung2021-cpu

## Maintainer focus

- Korean transcript editing workflow inside Premiere Pro
- Local-first media processing
- Caption, silence, multicam and highlight helpers
- Windows creator workflow and CUDA setup
- Security review for file paths, the local API, dependencies, and ExtendScript side effects
- Documentation and example outputs

## Release process

1. Update tests
2. Update README if behaviour changes
3. Update CHANGELOG
4. Run `python -m pytest` from `kocut/` and `npm test` from `kocut/apps/panel/`
5. Bump the version in `kocut/CSXS/manifest.xml`, `kocut/package.json` and `kocut/apps/panel/package.json`
6. Commit with a release message
7. Push to `main` and confirm CI is green
8. Create a version tag and a GitHub Release with notes
