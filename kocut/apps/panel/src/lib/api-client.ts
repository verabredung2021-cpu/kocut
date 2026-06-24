// FILE: apps/panel/src/lib/api-client.ts
// Type-safe API client for the Python FastAPI backend.

import type {
  Segment, Subtitle, CutRange, SilenceDetectResponse,
  SpeakerSegment, CutEntry, TrackMapping,
  ImageResult, StockAsset, Highlight,
} from '../shared/types'

const API_BASE = import.meta.env.VITE_API_URL
  || (typeof window !== 'undefined' && (window as any).__KOCUT_API_URL__)
  || 'http://127.0.0.1:7860'

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const url = `${API_BASE}${path}`
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error((err as any).detail ?? `HTTP ${res.status}`)
  }
  return res.json() as Promise<T>
}

// ── Health ─────────────────────────────────────────────────────────────────────

export const health = () => request<{ status: string }>('/health')

// ── Transcription ──────────────────────────────────────────────────────────────

export interface TranscribeRequest {
  wav_path: string
  language?: string
  model?: 'large-v3' | 'turbo' | 'large-v2' | 'medium' | 'small'
  vad_filter?: boolean
  word_timestamps?: boolean
}

export interface TranscribeResponse {
  job_id: string
  segments: Segment[]
  language: string
  duration: number
}

export const transcribe = (body: TranscribeRequest) =>
  request<TranscribeResponse>('/transcribe', { method: 'POST', body: JSON.stringify(body) })

export const getWhisperModels = () =>
  request<{ models: { id: string; label: string; vram_gb: number }[]; current: string }>('/transcribe/models')

// ── Subtitle splitting & translation ──────────────────────────────────────────

export interface SplitSubsRequest {
  segments: Segment[]
}

export const splitSubtitles = (segments: Segment[]) =>
  request<Subtitle[]>('/transcribe/split-subs', {
    method: 'POST',
    body: JSON.stringify({ segments }),
  })

export const translateSubtitles = (subtitles: Subtitle[], target_lang: string) =>
  request<Subtitle[]>('/transcribe/translate', {
    method: 'POST',
    body: JSON.stringify({ subtitles, target_lang }),
  })

// ── Silence ────────────────────────────────────────────────────────────────────

export const detectSilence = (body: {
  wav_path: string
  padding_ms?: number
  min_silence_ms?: number
  preserve_events?: boolean
  vad_threshold?: number
}) =>
  request<SilenceDetectResponse>('/silence/detect', {
    method: 'POST',
    body: JSON.stringify(body),
  })

// ── Multicam ───────────────────────────────────────────────────────────────────

export const diarize = (body: { wav_path: string; num_speakers?: number }) =>
  request<{ segments: SpeakerSegment[]; speakers: string[]; duration: number }>(
    '/multicam/diarize',
    { method: 'POST', body: JSON.stringify(body) }
  )

export const planMulticam = (body: {
  diarization: SpeakerSegment[]
  mapping: TrackMapping
  min_shot_ms?: number
  wide_fallback?: string
}) =>
  request<{ cuts: CutEntry[]; total_cuts: number; duration: number }>(
    '/multicam/plan',
    { method: 'POST', body: JSON.stringify(body) }
  )

// ── Image ──────────────────────────────────────────────────────────────────────

export const removeBackground = (image_path: string) =>
  request<ImageResult>('/image/rembg', { method: 'POST', body: JSON.stringify({ image_path }) })

export const upscaleImage = (image_path: string, scale: 2 | 4 = 2) =>
  request<ImageResult>('/image/upscale', { method: 'POST', body: JSON.stringify({ image_path, scale }) })

export const inpaintImage = (image_path: string, mask_png_b64: string) =>
  request<ImageResult>('/image/inpaint', { method: 'POST', body: JSON.stringify({ image_path, mask_png_b64 }) })

export const outpaintImage = (body: { image_path: string; aspect_ratio?: string; prompt?: string }) =>
  request<ImageResult>('/image/outpaint', { method: 'POST', body: JSON.stringify(body) })

// ── Stock ──────────────────────────────────────────────────────────────────────

export const searchStock = (q: string, source = 'all', page = 1, per_page = 20) =>
  request<{ results: StockAsset[]; total: number; page: number; per_page: number }>(
    `/stock/search?q=${encodeURIComponent(q)}&source=${source}&page=${page}&per_page=${per_page}`
  )

// ── Highlights ─────────────────────────────────────────────────────────────────

export const extractHighlights = (body: {
  segments: Segment[]
  wav_path?: string
  max_results?: number
  min_duration_s?: number
  max_duration_s?: number
}) =>
  request<{ highlights: Highlight[]; bullet_points: string[]; total_duration: number }>(
    '/highlights/extract',
    { method: 'POST', body: JSON.stringify(body) }
  )
// -- KoCut direct Premiere sequence transcription ----------------------------
export interface SequenceAudioClip {
  media_path: string
  clip_name?: string
  track_index?: number
  clip_index?: number
  timeline_start: number
  timeline_end: number
  source_start?: number
  source_end?: number
  speed_percent?: number
  muted?: boolean
}

export interface SequenceAudioManifest {
  version?: number
  mode?: 'direct_media_decode' | string
  sequenceID?: string
  sequenceName?: string
  duration?: number
  sample_rate?: number
  clips: SequenceAudioClip[]
  debug?: unknown
}

export interface TranscribeSequenceRequest {
  sequence: SequenceAudioManifest
  language?: string
  model?: 'large-v3' | 'turbo' | 'large-v2' | 'medium' | 'small' | 'base'
  vad_filter?: boolean
  word_timestamps?: boolean
}

export const transcribeSequence = (body: TranscribeSequenceRequest) =>
  request<TranscribeResponse>('/transcribe/sequence', { method: 'POST', body: JSON.stringify(body) })
