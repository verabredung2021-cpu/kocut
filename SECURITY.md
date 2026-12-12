# Security Policy

KoCut is a local video editing assistant. It reads media files the user selects, serves a local
FastAPI backend on `127.0.0.1`, and edits the active Premiere Pro sequence through a CEP extension.

## Supported versions

Security reviews and fixes focus on the latest public release.

| Version | Supported |
| --- | --- |
| v1.0.x | Yes |
| v0.9.x and older | No (superseded standalone CLI) |

## Security areas of interest

Because KoCut handles arbitrary local file paths, filenames, media files, and export destinations,
the project pays special attention to:

- Path traversal and unsafe file writes in the backend
- Unsafe subprocess usage around FFmpeg and related tools
- Dependency vulnerabilities (Python and npm)
- Temporary file handling and cache directories
- Local API input validation (the API binds to loopback only; keep it that way)
- ExtendScript side effects on the open project (ripple delete, caption tracks)
- Key handling: API keys belong in the OS keyring or `KOCUT_*` environment variables, never in the
  repository or in issues

## Reporting a vulnerability

Please use GitHub private security advisories if available. If that is not available, contact the
maintainer through the GitHub profile.

Please include:

- A clear description of the issue
- Steps to reproduce
- Affected version or commit
- Example input if safe to share
- Expected and actual behaviour

Please do not publicly disclose a vulnerability until there has been a reasonable opportunity to
investigate and release a fix.
