// ============================================================
// FILE: apps/jsx/multicam.jsx
// Multicam: applies a cut list by toggling track opacity keyframes
// ============================================================

/**
 * applyMulticamCuts(planJSON, mapping)
 * planJSON: JSON string of [{ start, end, target_track }]
 * mapping:  { "V1": "speaker_a", "V2": "speaker_b", "V3": "wide" }
 *
 * For each segment, sets the target track to opacity 100 and all others to 0
 * using keyframes at segment boundaries.
 */
function applyMulticamCuts(planJSON, mappingJSON) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        var plan = JSON.parse(planJSON);
        var numVideoTracks = seq.videoTracks.numTracks;

        // Clear existing opacity keyframes on all tracks first
        for (var t = 0; t < numVideoTracks; t++) {
            clearTrackOpacityKeyframes(seq.videoTracks[t]);
        }

        // Group tracks: V0 = index 0, V1 = index 1 (1-indexed in UI = 0-indexed in API)
        // plan.target_track is 1-indexed ("V1" = 1)
        for (var i = 0; i < plan.length; i++) {
            var seg = plan[i];
            var activeTrackIdx = parseInt(seg.target_track, 10) - 1; // convert to 0-indexed
            var startSec = parseFloat(seg.start);
            var endSec   = parseFloat(seg.end);

            for (var t2 = 0; t2 < numVideoTracks; t2++) {
                var track = seq.videoTracks[t2];
                var opacity = (t2 === activeTrackIdx) ? 100 : 0;

                // Set keyframe at segment start
                setTrackOpacityAtTime(track, startSec, opacity);

                // Also set at (start - 1 frame) to avoid bleed from previous segment
                var frameDur = 1.0 / seq.getSettings().videoFrameRate.seconds;
                if (startSec > frameDur) {
                    setTrackOpacityAtTime(track, startSec - frameDur,
                        (t2 === activeTrackIdx) ? 0 : 100);
                }
            }
        }

        // After last segment: reset to V1 (first track) fully visible
        var lastEnd = plan.length > 0 ? parseFloat(plan[plan.length - 1].end) : 0;
        for (var t3 = 0; t3 < numVideoTracks; t3++) {
            setTrackOpacityAtTime(seq.videoTracks[t3], lastEnd, t3 === 0 ? 100 : 0);
        }

        return JSON.stringify({ success: true, cuts: plan.length });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * applyMulticamPreview(planJSON, previewDuration)
 * Only applies the first `previewDuration` seconds for preview.
 */
function applyMulticamPreview(planJSON, previewDuration) {
    try {
        var plan = JSON.parse(planJSON);
        var limit = parseFloat(previewDuration) || 60;
        var filtered = [];
        for (var i = 0; i < plan.length; i++) {
            if (plan[i].start < limit) {
                filtered.push(plan[i]);
            }
        }
        return applyMulticamCuts(JSON.stringify(filtered), "{}");
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * clearMulticamCuts()
 * Resets all tracks to 100% opacity (no opacity keyframes).
 */
function clearMulticamCuts() {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        for (var t = 0; t < seq.videoTracks.numTracks; t++) {
            clearTrackOpacityKeyframes(seq.videoTracks[t]);
            // Set flat 100% opacity
            for (var c = 0; c < seq.videoTracks[t].clips.numItems; c++) {
                var clip = seq.videoTracks[t].clips[c];
                try {
                    clip.opacity.setValue(100);
                } catch (_) {}
            }
        }
        return JSON.stringify({ success: true });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * getDiarizationTrackInfo()
 * Returns names and clip counts of all video tracks (for mapping UI).
 */
function getDiarizationTrackInfo() {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        var tracks = [];
        for (var t = 0; t < seq.videoTracks.numTracks; t++) {
            var track = seq.videoTracks[t];
            tracks.push({
                index: t,
                trackIndex: t + 1,  // 1-indexed
                name: track.name || ("V" + (t + 1)),
                clips: track.clips.numItems
            });
        }
        return JSON.stringify(tracks);
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

function clearTrackOpacityKeyframes(track) {
    try {
        for (var c = 0; c < track.clips.numItems; c++) {
            var clip = track.clips[c];
            var prop = clip.opacity;
            if (prop && prop.numKeys > 0) {
                for (var k = prop.numKeys - 1; k >= 0; k--) {
                    prop.removeKey(k);
                }
            }
        }
    } catch (_) {}
}

function setTrackOpacityAtTime(track, seconds, opacityValue) {
    try {
        for (var c = 0; c < track.clips.numItems; c++) {
            var clip = track.clips[c];
            var clipStart = ticksToSeconds(clip.start.ticks);
            var clipEnd   = ticksToSeconds(clip.end.ticks);
            if (seconds >= clipStart && seconds <= clipEnd) {
                var localTime = seconds - clipStart;
                clip.opacity.addKey(localTime);
                clip.opacity.setValueAtKey(
                    clip.opacity.numKeys - 1,
                    opacityValue
                );
            }
        }
    } catch (_) {}
}
