# Security Review Notes

This file tracks non-sensitive security review tasks.

## File handling

- Validate input paths (media, output, model directories)
- Avoid unsafe overwrites of existing user files
- Avoid writing outside selected output directories
- Handle unusual filenames and non-ASCII paths safely

## Local API

- Keep the FastAPI server bound to `127.0.0.1`
- Validate request bodies with pydantic models (no raw `dict` passthrough for destructive actions)
- Cap upload/response sizes where media is involved
- Treat `/settings` and `/cache/clear` as local-only admin endpoints

## Subprocess handling

- Avoid shell execution when possible
- Pass arguments as lists
- Validate FFmpeg paths and media paths
- Capture and report errors safely

## ExtendScript side effects

- Ripple delete changes the user's open project: confirm the target sequence and range before running
- Caption track creation must not overwrite existing tracks silently
- Report host errors back to the panel with the original message

## Keys and exports

- API keys belong in the OS keyring (`kocut` service) or `KOCUT_*` environment variables
- Escape text where needed in generated files
- Avoid embedding private absolute paths in exported artifacts unless the target editor requires it
