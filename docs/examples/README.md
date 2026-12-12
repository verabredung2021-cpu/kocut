# Example exports

This folder contains small, media-free examples of the file formats the earlier standalone pipeline
(v0.x) produced: SRT subtitles, a CMX3600 EDL cut list, a Markdown cut report, and the analysis JSON.

The v1.0.0 panel applies edits directly on the Premiere timeline instead of exporting these files, so
treat the samples as **format references** for teams that still want file-based hand-off (or for
anyone re-adding export support). They are not output of the current panel.

| File | Format |
| --- | --- |
| `sample.srt` | SubRip subtitles |
| `sample.cuts.edl` | CMX3600 EDL with keep ranges |
| `sample.cuts.md` | Human-readable cut report |
| `sample.meta.json` | Analysis result (cuts, reasons, exports) |

No private video, audio, patient, client, or production media should be committed to this repository.
