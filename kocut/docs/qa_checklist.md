# QA Checklist — Cutback Clone

Last updated: 2025-06

## Setup

- [ ] `node scripts/dev-setup.js` runs without error
- [ ] Extension appears in Premiere Pro → Window → Extensions → Cutback
- [ ] `npm run start:backend` starts on port 7860 (or auto-increments to 7861)
- [ ] Panel header shows green "online" dot
- [ ] Panel header shows active sequence name when sequence is open

---

## Phase 1 — Text Transcription & Subtitles

**Fixture:** `tests/fixtures/sample_5min.mp4` (5-minute Korean interview)

- [ ] Open sequence in Premiere. Panel detects sequence name within 2s.
- [ ] Click "트랜스크립트 만들기" → progress bar appears for audio extraction
- [ ] Within 30 seconds: Korean transcript appears in word view
- [ ] Words with low confidence (prob < 0.6) appear in orange
- [ ] Hover over a word → Premiere playhead jumps to that word's timecode
- [ ] Drag-select a span of words → words highlight in blue
- [ ] Press Delete → selected words disappear from transcript AND gap closes in timeline
- [ ] Ctrl+Z → deleted words reappear and timeline ripple is NOT reversed (ExtendScript limitation — document)
- [ ] "자막 트랙 생성" → V2 gets Korean caption track with correct timecodes
- [ ] Set lang to "+ 영어" → V3 gets English caption track
- [ ] Korean captions render readable in Premiere program monitor

---

## Phase 2 — Smart Silence Removal

**Fixture:** `tests/fixtures/sample_30min.mp4` (30-minute talk)

- [ ] Click "분석 시작" → waveform appears, red regions overlay silence zones
- [ ] Yellow/amber regions indicate preserved sound events (laughter)
- [ ] Stats show silence %, cuts count, preserved count
- [ ] Adjust padding slider → cut ranges update (no re-analyse needed after first run)
- [ ] Click "적용" → ripple deletes applied in reverse order; no artifacts
- [ ] 30-min test: processing completes under 10 minutes (on RTX 3060)
- [ ] Laugh/applause regions visible in timeline remain intact

---

## Phase 3 — Auto Multicam

**Fixture:** `tests/fixtures/sample_multicam.mp4` (2 speakers, 3 cameras, 20 min)

- [ ] Click "화자 분리 시작" → diarization timeline bar appears (2 colors)
- [ ] Track V1/V2/V3 drop zones shown; auto-mapping assigns speakers
- [ ] Drag SPEAKER_00 badge onto V2 → mapping updates immediately
- [ ] "컷 플랜 생성" → cut plan list shows all cuts with target track
- [ ] "60초 미리보기" → opacity keyframes applied to first 60s, playhead rewinds
- [ ] Preview plays correctly in Premiere
- [ ] "전체 적용" → full 20-min sequence processed in under 30s

---

## Phase 4 — AI Image / Stock

**Background removal (누끼)**
- [ ] Select a photo clip in timeline
- [ ] Click "누끼" → process completes in under 5s
- [ ] Alpha-channel PNG replaces original clip at same position/scale
- [ ] Transparency visible in Premiere preview

**Upscale**
- [ ] Select 720p image
- [ ] ×2 upscale → 1440p PNG replaces clip within 15s (GPU)
- [ ] ×4 upscale → 2880p PNG, under 45s

**Inpaint**
- [ ] Load clip → image preview appears
- [ ] Draw mask with brush → white strokes visible
- [ ] Click "수정" → inpainted result replaces clip

**Stock search**
- [ ] Search "한국 도시" → Pexels photos + videos load in grid
- [ ] Click a GIF from Giphy → file inserted at playhead
- [ ] Scroll to bottom → "더 불러오기" loads page 2

---

## Phase 5 — Highlights

**Fixture:** `tests/fixtures/sample_60min.mp4` (1-hour lecture)

- [ ] Click "하이라이트 추출" → progress shows Transcribing → AI 분석 중
- [ ] Within 5 minutes: 7–10 highlight cards appear with titles, scores, times
- [ ] Bullet point summary rendered above cards
- [ ] Click "미리보기" on a highlight → Premiere jumps to that timecode
- [ ] "쇼츠로 만들기" → new 9:16 sequence created in project panel within 30s
- [ ] New sequence contains Auto Reframe effect on video clips

---

## Common / Settings

- [ ] Settings panel: paste API key → save → refresh → key persists (keychain)
- [ ] GPU toggle: switch to CPU → transcription still works (slower)
- [ ] Whisper model selector: switching to "turbo" → next transcription uses turbo
- [ ] "로그 보기" → last 10KB of log visible in panel
- [ ] "캐시 비우기" → `~/.cutback/cache/` emptied

---

## Edge Cases

- [ ] No active sequence → yellow warning banner; analyse buttons disabled
- [ ] API offline → red "offline" dot; user-facing error on action attempt
- [ ] Empty WAV (0-byte) → graceful error message, no crash
- [ ] Very short sequence (< 3s) → transcription returns empty or minimal result
- [ ] Anthropic key invalid → translate/split_subs falls back to raw segments gracefully
- [ ] Pexels/Giphy key empty → stock search shows "API key required" message

---

## Performance Targets

| Test                           | Target     | Pass? |
|--------------------------------|------------|-------|
| 5-min transcript display       | < 30s      | [ ]   |
| 30-min silence analysis        | < 10 min   | [ ]   |
| Multicam plan (20-min, 2 spkr) | < 10 min   | [ ]   |
| Multicam apply (20-min)        | < 30s      | [ ]   |
| 1080p rembg                    | < 5s       | [ ]   |
| 1080p ×2 upscale               | < 15s      | [ ]   |
| 60-min highlights              | < 5 min    | [ ]   |
| Shorts sequence creation       | < 30s      | [ ]   |
