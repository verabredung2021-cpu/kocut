// FILE: apps/jsx/kocut_host_timefix.jsx
// KoCut Premiere host script. Standalone, no includes.
// Direct Premiere sequence audio manifest mode. No AME/WAV export.

var KOCUT_TICKS_PER_SECOND = 254016000000.0;
if (typeof $ !== "undefined") {
    if (!$._kocut) { $._kocut = {}; }
    $._kocut.loadedAt = (new Date()).toString();
    $._kocut.workingSequenceID = $._kocut.workingSequenceID || "";
}

function _kc_escape(s) {
    s = String(s);
    return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/\t/g, '\\t');
}
function _kc_is_array(v) {
    try { if (v && v.constructor === Array) return true; } catch (e1) {}
    try { if (Object.prototype.toString.call(v) === '[object Array]') return true; } catch (e2) {}
    return false;
}
function _kocut_json_value(v, depth) {
    if (depth > 12) return 'null';
    if (v === null || typeof v === 'undefined') return 'null';
    var t = typeof v;
    if (t === 'string') return '"' + _kc_escape(v) + '"';
    if (t === 'number') {
        try { if (isNaN(v) || !isFinite(v)) return '0'; } catch (e0) {}
        return String(v);
    }
    if (t === 'boolean') return v ? 'true' : 'false';
    if (t === 'function') return 'null';
    if (_kc_is_array(v)) {
        var a = [];
        var n = 0;
        try { n = Number(v.length) || 0; } catch (e1) { n = 0; }
        for (var i = 0; i < n; i++) {
            try { a.push(_kocut_json_value(v[i], depth + 1)); } catch (ea) { a.push('null'); }
        }
        return '[' + a.join(',') + ']';
    }
    var props = [];
    for (var k in v) {
        try {
            if (typeof v[k] === 'function') continue;
            props.push('"' + _kc_escape(k) + '":' + _kocut_json_value(v[k], depth + 1));
        } catch (ep) {}
    }
    return '{' + props.join(',') + '}';
}
function _kocut_json(obj) {
    try { return _kocut_json_value(obj, 0); }
    catch (e) { return '{"error":"KoCut JSON serialization failed","detail":"' + _kc_escape(String(e)) + '"}'; }
}

function _kocut_norm_number(n) {
    try {
        n = Number(n);
        if (isNaN(n) || !isFinite(n)) return 0;
        if (Math.abs(n) > 1000000) return n / KOCUT_TICKS_PER_SECOND;
        return n;
    } catch (e) { return 0; }
}
function _kocut_time_seconds(t) {
    try { if (t === null || typeof t === 'undefined') return 0; } catch (e0) { return 0; }
    try { if (typeof t.seconds !== 'undefined') return _kocut_norm_number(t.seconds); } catch (e1) {}
    try { if (typeof t.ticks !== 'undefined') return _kocut_norm_number(t.ticks); } catch (e2) {}
    try { if (t && typeof t.toString === 'function') return _kocut_norm_number(String(t.toString())); } catch (e3) {}
    return _kocut_norm_number(t);
}
function _kocut_collection_count(c) {
    if (!c) return 0;
    try { if (typeof c.numItems !== 'undefined') return Number(c.numItems); } catch (e1) {}
    try { if (typeof c.numTracks !== 'undefined') return Number(c.numTracks); } catch (e2) {}
    try { if (typeof c.numSequences !== 'undefined') return Number(c.numSequences); } catch (e3) {}
    try { if (typeof c.length !== 'undefined') return Number(c.length); } catch (e4) {}
    var count = 0;
    for (var i = 0; i < 512; i++) {
        try { if (c[i]) count = i + 1; else if (i > count + 8) break; } catch (e5) { break; }
    }
    return count;
}
function _kocut_sequence_info(seq, source) {
    if (!seq) return null;
    var sid = '';
    var name = 'Sequence';
    try { sid = String(seq.sequenceID || seq.id || ''); } catch (e0) {}
    try { name = String(seq.name || name); } catch (e1) {}
    var duration = 0;
    try { duration = _kocut_time_seconds(seq.end); } catch (e2) {}
    var width = 0, height = 0, frameRate = 0;
    try { width = Number(seq.frameSizeHorizontal || 0); } catch (e3) {}
    try { height = Number(seq.frameSizeVertical || 0); } catch (e4) {}
    try { frameRate = Number(seq.timebase || 0); } catch (e5) {}
    var vt = 0, at = 0;
    try { vt = _kocut_collection_count(seq.videoTracks); } catch (e6) {}
    try { at = _kocut_collection_count(seq.audioTracks); } catch (e7) {}
    return { id: sid || name, sequenceID: sid, name: name, duration: duration, frameRate: frameRate, width: width, height: height, videoTracks: vt, audioTracks: at, source: source || 'unknown' };
}
function _kocut_get_sequence_by_id(sequenceID) {
    try {
        var seqs = app.project.sequences;
        var n = _kocut_collection_count(seqs);
        for (var i = 0; i < n; i++) {
            var s = seqs[i];
            if (!s) continue;
            var sid = '';
            try { sid = String(s.sequenceID || s.id || ''); } catch (e0) {}
            var nm = '';
            try { nm = String(s.name || ''); } catch (e1) {}
            if (sid === String(sequenceID) || nm === String(sequenceID)) return s;
        }
    } catch (e2) {}
    return null;
}
function _kocut_active_sequence(sequenceID) {
    var seq = null;
    try { if (sequenceID) seq = _kocut_get_sequence_by_id(sequenceID); } catch (e0) {}
    if (seq) return seq;
    try { if ($._kocut && $._kocut.workingSequenceID) seq = _kocut_get_sequence_by_id($._kocut.workingSequenceID); } catch (e1) {}
    if (seq) return seq;
    try { if (app.project.activeSequence) return app.project.activeSequence; } catch (e2) {}
    try {
        app.enableQE();
        var q = qe.project.getActiveSequence();
        if (q) {
            var qName = '';
            try { qName = String(q.name); } catch (e3) {}
            var seqs = app.project.sequences;
            var n = _kocut_collection_count(seqs);
            for (var i = 0; i < n; i++) {
                var s = seqs[i];
                if (!s) continue;
                try { if (String(s.name) === qName) return s; } catch (e4) {}
            }
        }
    } catch (e5) {}
    try {
        var all = app.project.sequences;
        var count = _kocut_collection_count(all);
        if (count === 1 && all[0]) return all[0];
    } catch (e6) {}
    return null;
}

function ping() { return _kocut_json({ ok: true, host: 'KoCut', loadedAt: $._kocut.loadedAt }); }
function getSequenceInfo() {
    try {
        var seq = _kocut_active_sequence('');
        if (!seq) return _kocut_json({ error: 'No active Premiere sequence' });
        return _kocut_json(_kocut_sequence_info(seq, 'app.project.activeSequence'));
    } catch (e) { return _kocut_json({ error: 'getSequenceInfo failed: ' + e.toString(), line: e.line || null }); }
}
function listProjectSequences() {
    try {
        var out = [];
        var seqs = app.project.sequences;
        var n = _kocut_collection_count(seqs);
        for (var i = 0; i < n; i++) {
            try { if (seqs[i]) out.push(_kocut_sequence_info(seqs[i], 'project.sequences')); } catch (e1) {}
        }
        return _kocut_json({ sequences: out, debug: { count: n, loadedAt: $._kocut.loadedAt } });
    } catch (e) { return _kocut_json({ error: 'listProjectSequences failed: ' + e.toString(), line: e.line || null, sequences: [] }); }
}
function setWorkingSequence(sequenceID) {
    try {
        var seq = _kocut_get_sequence_by_id(sequenceID);
        if (!seq) return _kocut_json({ error: 'Sequence not found: ' + String(sequenceID) });
        try { app.project.openSequence(seq.sequenceID); } catch (e0) {}
        try { app.project.activeSequence = seq; } catch (e1) {}
        $._kocut.workingSequenceID = String(seq.sequenceID || seq.id || sequenceID);
        return _kocut_json(_kocut_sequence_info(seq, 'setWorkingSequence'));
    } catch (e) { return _kocut_json({ error: 'setWorkingSequence failed: ' + e.toString(), line: e.line || null }); }
}
function setKocutSequence(sequenceID) { return setWorkingSequence(sequenceID); }

function _kocut_project_item_path(projectItem) {
    if (!projectItem) return '';
    try { var p = projectItem.getMediaPath(); if (p) return String(p); } catch (e1) {}
    return '';
}
function _kocut_clip_speed(clip) {
    try { if (clip.getSpeed) { var s = Number(clip.getSpeed()); if (!isNaN(s) && s > 0) return s; } } catch (e1) {}
    try { if (typeof clip.speed !== 'undefined') { var s2 = Number(clip.speed); if (!isNaN(s2) && s2 > 0) return s2; } } catch (e2) {}
    return 100;
}
function getActiveSequenceAudioManifest(sequenceID) {
    try {
        var seq = _kocut_active_sequence(sequenceID);
        if (!seq) return _kocut_json({ error: 'No active Premiere sequence. Open a timeline sequence and click Refresh.' });
        var info = _kocut_sequence_info(seq, 'direct_media_decode');
        var duration = Number(info.duration || 0);
        var clips = [];
        var debug = { mode: 'direct_media_decode', sequenceName: info.name, sequenceID: info.sequenceID, audioTrackCount: 0, skipped: [] };
        var tracks = null;
        try { tracks = seq.audioTracks; } catch (e0) {}
        var trackCount = _kocut_collection_count(tracks);
        debug.audioTrackCount = trackCount;
        for (var ti = 0; ti < trackCount; ti++) {
            var track = null;
            try { track = tracks[ti]; } catch (e1) { track = null; }
            if (!track) continue;
            var muted = false;
            try { if (track.isMuted && track.isMuted()) muted = true; } catch (e2) {}
            try { if (track.muted === true) muted = true; } catch (e3) {}
            if (muted) continue;
            var items = null;
            try { items = track.clips; } catch (e4) {}
            var itemCount = _kocut_collection_count(items);
            for (var ci = 0; ci < itemCount; ci++) {
                var clip = null;
                try { clip = items[ci]; } catch (e5) { clip = null; }
                if (!clip) continue;
                var start = _kocut_time_seconds(clip.start);
                var end = _kocut_time_seconds(clip.end);
                var sourceStart = _kocut_time_seconds(clip.inPoint);
                var sourceEnd = _kocut_time_seconds(clip.outPoint);
                var clipDuration = Math.max(0, end - start);
                if (clipDuration <= 0.001) continue;
                if (duration < end) duration = end;
                var path = '';
                try { path = _kocut_project_item_path(clip.projectItem); } catch (e6) {}
                var clipName = '';
                try { clipName = String(clip.name || ''); } catch (e7) {}
                if (!path) {
                    debug.skipped.push({ track: ti, clip: ci, name: clipName, reason: 'No media path. Nested sequence, generated media, or offline clip.' });
                    continue;
                }
                clips.push({ media_path: path, clip_name: clipName, track_index: ti, clip_index: ci, timeline_start: start, timeline_end: end, source_start: sourceStart, source_end: sourceEnd, speed_percent: _kocut_clip_speed(clip), muted: muted });
            }
        }
        if (clips.length === 0) return _kocut_json({ error: 'No usable audio clips found in the active Premiere sequence. Put an audio clip on the timeline or check whether the media is offline/nested.', sequenceID: info.sequenceID, sequenceName: info.name, debug: debug });
        return _kocut_json({ version: 1, mode: 'direct_media_decode', sequenceID: info.sequenceID, sequenceName: info.name, duration: duration, sample_rate: 16000, clips: clips, debug: debug });
    } catch (e) { return _kocut_json({ error: 'getActiveSequenceAudioManifest failed: ' + e.toString(), line: e.line || null }); }
}

function setPlayheadPosition(seconds) {
    try {
        var seq = _kocut_active_sequence('');
        if (!seq) return _kocut_json({ error: 'No active sequence' });
        var t = new Time();
        t.seconds = Number(seconds) || 0;
        try { seq.setPlayerPosition(t.ticks); } catch (e1) { try { seq.setPlayerPosition(t); } catch (e2) {} }
        return _kocut_json({ success: true, seconds: Number(seconds) || 0 });
    } catch (e) { return _kocut_json({ error: 'setPlayheadPosition failed: ' + e.toString(), line: e.line || null }); }
}
function rippleDeleteRange(inSec, outSec) {
    try {
        var seq = _kocut_active_sequence('');
        if (!seq) return _kocut_json({ error: 'No active sequence' });
        // Best effort. Premiere scripting has version-dependent edit APIs.
        // If exact ripple delete fails, return a clear message instead of silent corruption.
        if (Number(outSec) <= Number(inSec)) return _kocut_json({ error: 'Invalid cut range' });
        try {
            var inT = new Time(); inT.seconds = Number(inSec) || 0;
            var outT = new Time(); outT.seconds = Number(outSec) || 0;
            seq.setInPoint(inT.ticks); seq.setOutPoint(outT.ticks);
            if (seq.extract) { seq.extract(); return _kocut_json({ success: true, method: 'sequence.extract', in: Number(inSec), out: Number(outSec) }); }
        } catch (e1) {}
        return _kocut_json({ success: false, error: 'Ripple delete is not implemented for this Premiere scripting host yet.', in: Number(inSec), out: Number(outSec) });
    } catch (e) { return _kocut_json({ error: 'rippleDeleteRange failed: ' + e.toString(), line: e.line || null }); }
}
function rippleDeleteRanges(cutsJson) {
    try {
        var cuts = [];
        try { cuts = eval(cutsJson); } catch (e0) { cuts = []; }
        var results = [];
        for (var i = cuts.length - 1; i >= 0; i--) results.push(rippleDeleteRange(cuts[i].in, cuts[i].out));
        return _kocut_json({ success: true, applied: results.length, results: results });
    } catch (e) { return _kocut_json({ error: 'rippleDeleteRanges failed: ' + e.toString(), line: e.line || null }); }
}
function createCaptionTrack(jsonText, language, targetTrack) {
    return _kocut_json({ success: false, error: 'Caption creation is experimental in KoCut v1.0.0 MVP.', language: language, targetTrack: targetTrack });
}
function renderSequenceAudio(sequenceID, outPath) { return _kocut_json({ error: 'KoCut direct mode is enabled. AME export is disabled. Use getActiveSequenceAudioManifest + /transcribe/sequence.', direct_mode: true }); }
function pollAudioJob(jobID) { return _kocut_json({ jobID: jobID, status: 'error', progress: 0, error: 'AME polling is disabled in KoCut direct mode.' }); }
