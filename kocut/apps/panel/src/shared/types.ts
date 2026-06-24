// FILE: apps/panel/src/shared/types.ts
// Shared type definitions across all features

// ── Transcription ──────────────────────────────────────────────────────────────

export interface WordTimestamp {
  start: number
  end: number
  word: string
  prob: number
}

export interface Segment {
  start: number
  end: number
  text: string
  words: WordTimestamp[]
}

export interface Subtitle {
  start: number
  end: number
  text: string
}

// ── Silence ────────────────────────────────────────────────────────────────────

export interface CutRange {
  start: number
  end: number
  duration: number
}

export interface SilenceDetectResponse {
  cuts: CutRange[]
  total_silence_s: number
  preserved_events: SoundEvent[]
  stats: {
    audio_duration: number
    silence_ratio: number
    cuts_count: number
    preserved_count: number
  }
}

export interface SoundEvent {
  start: number
  end: number
  class: string
  score: number
}

// ── Multicam ───────────────────────────────────────────────────────────────────

export interface SpeakerSegment {
  start: number
  end: number
  speaker_id: string
}

export interface CutEntry {
  start: number
  end: number
  target_track: number
  speaker_id: string
}

export type TrackMapping = Record<string, string>  // "V1" → "SPEAKER_00"

// ── Image ──────────────────────────────────────────────────────────────────────

export interface ImageResult {
  job_id: string
  output_path: string
}

// ── Stock ──────────────────────────────────────────────────────────────────────

export type StockSource = 'pexels_photo' | 'pexels_video' | 'giphy'

export interface StockAsset {
  id: string
  source: StockSource
  thumbnail_url: string
  download_url: string
  width: number
  height: number
  title: string
  duration_s?: number
}

// ── Highlights ─────────────────────────────────────────────────────────────────

export interface Highlight {
  start: number
  end: number
  duration: number
  title: string
  score: number
  reason: string
}

// ── Job / WS ───────────────────────────────────────────────────────────────────

export type JobStatus = 'idle' | 'running' | 'done' | 'error'

export interface JobState {
  id: string
  status: JobStatus
  progress: number
  error?: string
}

// ── Sequence ───────────────────────────────────────────────────────────────────

export interface SequenceInfo {
  id: string
  sequenceID?: string
  name: string
  duration: number
  frameRate: number
  width: number
  height: number
  videoTracks?: number
  audioTracks?: number
  source?: string
  debug?: unknown
}
