// ============================================================
// FILE: apps/jsx/subtitles.jsx
// Caption / subtitle track generation using Essential Graphics
// ============================================================

/**
 * createCaptionTrack(segmentsJSON, language, trackIndex)
 * segmentsJSON: JSON string of [{ start, end, text }, ...]
 * language: "ko" | "en" | "ja"
 * trackIndex: video track to place captions above (1 = V1, 2 = V2, etc.)
 *
 * Creates a new Captions track and populates it with CEA-608 / SRT-style
 * subtitle clips.
 */
function createCaptionTrack(segmentsJSON, language, trackIndex) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        var segments = JSON.parse(segmentsJSON);
        if (!segments || !segments.length) {
            return JSON.stringify({ error: "No segments provided" });
        }

        var trackIdx = trackIndex || 1;

        // Add a new caption track
        var captionTrack = seq.captionTracks.addCaptionTrack(
            "Subtitle",   // track name
            language,     // language code
            trackIdx      // above video track index
        );

        if (!captionTrack) {
            // Fallback: try adding to existing caption track
            if (seq.captionTracks.numTracks === 0) {
                return JSON.stringify({ error: "Could not create caption track" });
            }
            captionTrack = seq.captionTracks[seq.captionTracks.numTracks - 1];
        }

        var langLabel = language === "ko" ? "KO"
                      : language === "en" ? "EN"
                      : language === "ja" ? "JA" : language.toUpperCase();

        captionTrack.name = "Cutback " + langLabel + " Subtitles";

        // Insert caption clips
        for (var i = 0; i < segments.length; i++) {
            var seg = segments[i];
            var startSec = parseFloat(seg.start);
            var endSec   = parseFloat(seg.end);
            var text     = seg.text || "";

            // Duration must be > 0
            if (endSec <= startSec) endSec = startSec + 0.1;

            captionTrack.addCaption(text, startSec, endSec - startSec);
        }

        return JSON.stringify({
            success: true,
            trackName: captionTrack.name,
            count: segments.length,
            language: language
        });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * clearCaptionTrack(trackName)
 * Removes all caption clips from a named track.
 */
function clearCaptionTrack(trackName) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        for (var t = 0; t < seq.captionTracks.numTracks; t++) {
            var track = seq.captionTracks[t];
            if (track.name === trackName) {
                // Remove all clips in reverse
                for (var c = track.clips.numItems - 1; c >= 0; c--) {
                    track.clips[c].remove(false, false);
                }
                return JSON.stringify({ success: true, cleared: trackName });
            }
        }
        return JSON.stringify({ error: "Track not found: " + trackName });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * listCaptionTracks()
 * Returns all current caption tracks.
 */
function listCaptionTracks() {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        var tracks = [];
        for (var t = 0; t < seq.captionTracks.numTracks; t++) {
            var track = seq.captionTracks[t];
            tracks.push({
                index: t,
                name: track.name,
                clips: track.clips.numItems
            });
        }
        return JSON.stringify(tracks);
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * exportCaptionTrackAsSRT(trackName, outPath)
 * Exports a caption track as an SRT file.
 */
function exportCaptionTrackAsSRT(trackName, outPath) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        for (var t = 0; t < seq.captionTracks.numTracks; t++) {
            var track = seq.captionTracks[t];
            if (track.name === trackName) {
                var srt = "";
                for (var c = 0; c < track.clips.numItems; c++) {
                    var clip = track.clips[c];
                    var idx = c + 1;
                    var startSec = ticksToSeconds(clip.start.ticks);
                    var endSec   = ticksToSeconds(clip.end.ticks);
                    srt += idx + "\n";
                    srt += formatSRTTime(startSec) + " --> " + formatSRTTime(endSec) + "\n";
                    srt += clip.caption + "\n\n";
                }

                var file = new File(outPath);
                file.encoding = "UTF-8";
                file.open("w");
                file.write(srt);
                file.close();

                return JSON.stringify({ success: true, path: outPath, count: track.clips.numItems });
            }
        }
        return JSON.stringify({ error: "Track not found: " + trackName });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

// ─── Utility ─────────────────────────────────────────────────────────────────

function formatSRTTime(seconds) {
    var h   = Math.floor(seconds / 3600);
    var m   = Math.floor((seconds % 3600) / 60);
    var s   = Math.floor(seconds % 60);
    var ms  = Math.round((seconds % 1) * 1000);
    return pad2(h) + ":" + pad2(m) + ":" + pad2(s) + "," + pad3(ms);
}

function pad2(n) { return n < 10 ? "0" + n : String(n); }
function pad3(n) { return n < 10 ? "00" + n : n < 100 ? "0" + n : String(n); }
