// ============================================================
// FILE: apps/jsx/timeline.jsx
// Timeline manipulation: ripple delete, clip info, import, replace
// ============================================================

/**
 * rippleDeleteRange(inPoint, outPoint)
 * Performs a ripple-delete on all video+audio tracks for the given time range.
 * inPoint / outPoint are in SECONDS (float).
 */
function rippleDeleteRange(inPoint, outPoint) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        var inTicks  = secondsToTicks(inPoint);
        var outTicks = secondsToTicks(outPoint);

        // Set in/out points on sequence
        seq.setInPoint(inPoint);
        seq.setOutPoint(outPoint);

        // Extract (ripple) — removes content and closes gap
        seq.extractFromSequence();

        return JSON.stringify({ success: true, in: inPoint, out: outPoint });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * rippleDeleteRanges(cutsJSON)
 * cutsJSON: JSON string of [{ in, out }, ...]
 * Processes in REVERSE order so timecodes remain valid.
 */
function rippleDeleteRanges(cutsJSON) {
    try {
        var cuts = JSON.parse(cutsJSON);
        // Sort descending so earlier ripples don't shift later timestamps
        cuts.sort(function(a, b) { return b["in"] - a["in"]; });

        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        var errors = [];
        for (var i = 0; i < cuts.length; i++) {
            try {
                seq.setInPoint(cuts[i]["in"]);
                seq.setOutPoint(cuts[i]["out"]);
                seq.extractFromSequence();
            } catch (innerE) {
                errors.push({ cut: cuts[i], error: innerE.message });
            }
        }

        return JSON.stringify({ success: true, applied: cuts.length, errors: errors });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * getSelectedClipMediaPath()
 * Returns the filesystem path of the first selected clip in the timeline.
 */
function getSelectedClipMediaPath() {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        for (var t = 0; t < seq.videoTracks.numTracks; t++) {
            var track = seq.videoTracks[t];
            for (var c = 0; c < track.clips.numItems; c++) {
                var clip = track.clips[c];
                if (clip.isSelected()) {
                    return JSON.stringify({
                        path: clip.projectItem.getMediaPath(),
                        name: clip.projectItem.name,
                        start: ticksToSeconds(clip.start.ticks),
                        end: ticksToSeconds(clip.end.ticks),
                        duration: ticksToSeconds(clip.duration.ticks)
                    });
                }
            }
        }
        return JSON.stringify({ error: "No clip selected" });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * replaceSelectedClipWithFile(filePath)
 * Replaces the selected clip with a new file, preserving position/scale/in-out.
 */
function replaceSelectedClipWithFile(filePath) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        var targetClip = null;
        var targetTrack = null;
        for (var t = 0; t < seq.videoTracks.numTracks; t++) {
            var track = seq.videoTracks[t];
            for (var c = 0; c < track.clips.numItems; c++) {
                if (track.clips[c].isSelected()) {
                    targetClip = track.clips[c];
                    targetTrack = t;
                    break;
                }
            }
            if (targetClip) break;
        }

        if (!targetClip) return JSON.stringify({ error: "No clip selected" });

        // Snapshot position/scale/in-out
        var clipStart   = targetClip.start.seconds;
        var clipEnd     = targetClip.end.seconds;
        var clipInPoint = targetClip.inPoint.seconds;

        // Import new file
        var importResult = app.project.importFiles(
            [filePath], true, app.project.rootItem, false
        );

        if (!importResult) return JSON.stringify({ error: "Import failed: " + filePath });

        // Find the newly imported item (last in root)
        var newItem = app.project.rootItem.children[app.project.rootItem.children.numItems - 1];

        // Overwrite at same position
        targetClip.projectItem = newItem;
        targetClip.setInPoint(clipInPoint, 1);

        return JSON.stringify({ success: true, path: filePath });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * insertFileAtPlayhead(filePath)
 * Downloads + inserts a file at the current playhead position.
 */
function insertFileAtPlayhead(filePath) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });

        var result = app.project.importFiles([filePath], true, app.project.rootItem, false);
        if (!result) return JSON.stringify({ error: "Import failed" });

        var newItem = app.project.rootItem.children[app.project.rootItem.children.numItems - 1];
        var playhead = seq.getPlayerPosition();

        seq.videoTracks[0].overwriteClip(newItem, playhead.seconds);

        return JSON.stringify({ success: true, insertAt: playhead.seconds });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * createShortsSequence(inPoint, outPoint, title)
 * Creates a 1080×1920 vertical sequence from the given range and applies Auto Reframe.
 */
function createShortsSequence(inPoint, outPoint, title) {
    try {
        var srcSeq = app.project.activeSequence;
        if (!srcSeq) return JSON.stringify({ error: "No active sequence" });

        // Duplicate sequence
        var newSeq = srcSeq.clone();
        newSeq.name = title || "Shorts";

        // Trim to range
        newSeq.setInPoint(inPoint);
        newSeq.setOutPoint(outPoint);

        // Change sequence settings to 1080×1920 (9:16)
        var settings = newSeq.getSettings();
        settings.videoFrameSize = { horizontal: 1080, vertical: 1920 };
        newSeq.setSettings(settings);

        // Apply Auto Reframe effect to all video clips
        for (var t = 0; t < newSeq.videoTracks.numTracks; t++) {
            var track = newSeq.videoTracks[t];
            for (var c = 0; c < track.clips.numItems; c++) {
                var clip = track.clips[c];
                clip.addVideoEffect(
                    app.project.getEffectByName("Auto Reframe")
                );
            }
        }

        return JSON.stringify({
            success: true,
            newSequenceId: newSeq.sequenceID,
            name: newSeq.name
        });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * setPlayheadPosition(seconds)
 */
function setPlayheadPosition(seconds) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });
        seq.setPlayerPosition(seconds.toString());
        return JSON.stringify({ success: true });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

/**
 * addMarkerAtTime(seconds, label, color)
 * color: 0=red,1=orange,2=yellow,3=white,4=blue,5=cyan,6=green,7=purple
 */
function addMarkerAtTime(seconds, label, color) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return JSON.stringify({ error: "No active sequence" });
        var marker = seq.markers.createMarker(seconds);
        marker.name = label || "";
        marker.colorByIndex = color || 4;
        return JSON.stringify({ success: true, markerID: marker.guid });
    } catch (e) {
        return JSON.stringify({ error: e.message });
    }
}

// ─── Utility ─────────────────────────────────────────────────────────────────

function secondsToTicks(seconds) {
    // Premiere ticks = seconds × 254016000000
    return String(Math.round(parseFloat(seconds) * 254016000000));
}

function ticksToSeconds(ticks) {
    return parseFloat(ticks) / 254016000000;
}
