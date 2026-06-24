// FILE: apps/panel/src/features/highlights/HighlightsPanel.tsx
import { useCallback, useRef, useState } from 'react'
import { Sparkles, Loader2, Play, Film, Star, Clock } from 'lucide-react'
import { invoke } from '../../lib/jsx-bridge'
import * as api from '../../lib/api-client'
import type { Highlight, SequenceInfo } from '../../shared/types'

interface Props {
  sequence: SequenceInfo | null
}

type Phase = 'idle' | 'extracting' | 'transcribing' | 'analyzing' | 'done' | 'error'

export default function HighlightsPanel({ sequence }: Props) {
  const [phase,        setPhase]        = useState<Phase>('idle')
  const [errMsg,       setErrMsg]       = useState('')
  const [highlights,   setHighlights]   = useState<Highlight[]>([])
  const [bullets,      setBullets]      = useState<string[]>([])
  const [totalDur,     setTotalDur]     = useState(0)
  const [maxResults,   setMaxResults]   = useState(10)
  const [minDur,       setMinDur]       = useState(25)
  const [maxDur,       setMaxDur]       = useState(65)
  const [creating,     setCreating]     = useState<string | null>(null)
  const wavPathRef = useRef('')

  const run = useCallback(async () => {
    if (!sequence) return
    setPhase('extracting')
    setErrMsg('')
    setHighlights([])
    setBullets([])

    try {
      // Export audio
      const audioDir = await invoke<string>('getAudioOutputDir')
      const outPath = `${audioDir}/${sequence.id}_highlights.wav`
      const audioJob = await invoke<{ jobID: string; outPath: string }>('renderSequenceAudio', sequence.id, outPath)
      wavPathRef.current = audioJob.outPath

      // Poll
      await new Promise<void>((resolve, reject) => {
        const iv = setInterval(async () => {
          const st = await invoke<{ status: string }>('pollAudioJob', audioJob.jobID)
          if (st.status === 'done') { clearInterval(iv); resolve() }
          if (st.status === 'error') { clearInterval(iv); reject(new Error('Export failed')) }
        }, 1000)
      })

      // Transcribe
      setPhase('transcribing')
      const txRes = await api.transcribe({
        wav_path: wavPathRef.current,
        language: 'ko',
        model: 'turbo',   // speed priority for highlights
        vad_filter: true,
        word_timestamps: false,
      })

      // Extract highlights
      setPhase('analyzing')
      const hlRes = await api.extractHighlights({
        segments: txRes.segments,
        wav_path: wavPathRef.current,
        max_results: maxResults,
        min_duration_s: minDur,
        max_duration_s: maxDur,
      })

      setHighlights(hlRes.highlights)
      setBullets(hlRes.bullet_points)
      setTotalDur(hlRes.total_duration)
      setPhase('done')

    } catch (e: any) {
      setErrMsg(e.message)
      setPhase('error')
    }
  }, [sequence, maxResults, minDur, maxDur])

  const createShorts = useCallback(async (hl: Highlight) => {
    setCreating(hl.title)
    try {
      await invoke('createShortsSequence', hl.start, hl.end, hl.title)
    } catch (e: any) { setErrMsg(e.message) }
    finally { setCreating(null) }
  }, [])

  const previewHighlight = useCallback(async (hl: Highlight) => {
    await invoke('setPlayheadPosition', hl.start)
  }, [])

  const isRunning = ['extracting', 'transcribing', 'analyzing'].includes(phase)

  return (
    <div className="flex flex-col h-full">
      {/* Controls */}
      <div className="px-3 py-2 border-b border-[#333] space-y-2 shrink-0">
        <div className="flex gap-2">
          <label className="flex items-center gap-1 text-[11px] text-[#666]">
            최소 <input type="number" value={minDur} onChange={e => setMinDur(Number(e.target.value))}
              min={10} max={59} className="w-10 bg-[#2e2e2e] border border-[#444] rounded px-1 py-0.5 text-[11px] text-[#ccc] mx-1" />s
          </label>
          <label className="flex items-center gap-1 text-[11px] text-[#666]">
            최대 <input type="number" value={maxDur} onChange={e => setMaxDur(Number(e.target.value))}
              min={20} max={120} className="w-10 bg-[#2e2e2e] border border-[#444] rounded px-1 py-0.5 text-[11px] text-[#ccc] mx-1" />s
          </label>
          <label className="flex items-center gap-1 text-[11px] text-[#666]">
            개수 <input type="number" value={maxResults} onChange={e => setMaxResults(Number(e.target.value))}
              min={3} max={20} className="w-10 bg-[#2e2e2e] border border-[#444] rounded px-1 py-0.5 text-[11px] text-[#ccc] mx-1" />
          </label>
        </div>
        <button
          onClick={run}
          disabled={!sequence || isRunning}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 bg-[#0078d4] hover:bg-[#006abc] disabled:opacity-40 rounded text-white text-[11px] font-medium transition-colors"
        >
          {isRunning ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
          {phase === 'extracting' ? '오디오 추출 중…'
           : phase === 'transcribing' ? '트랜스크립션 중…'
           : phase === 'analyzing' ? 'AI 분석 중…'
           : '하이라이트 추출'}
        </button>
      </div>

      {phase === 'error' && (
        <div className="mx-3 my-2 p-2 bg-[#3a1010] border border-[#5a2020] rounded text-[#e84040] text-[11px]">{errMsg}</div>
      )}

      {phase === 'idle' && (
        <div className="flex flex-col items-center justify-center flex-1 gap-2 text-[#444]">
          <Sparkles size={28} strokeWidth={1} />
          <p className="text-[11px] text-center px-6">긴 영상에서 쇼츠로 만들기 좋은 구간을 자동으로 찾아드립니다</p>
        </div>
      )}

      {/* Summary stats */}
      {phase === 'done' && (
        <div className="px-3 py-1.5 border-b border-[#2a2a2a] shrink-0">
          <div className="flex gap-3 text-[11px] text-[#666]">
            <span>{fmtDur(totalDur)} 분석</span>
            <span className="text-[#2bc253]">{highlights.length}개 후보</span>
          </div>
        </div>
      )}

      {/* Bullet points */}
      {bullets.length > 0 && (
        <div className="px-3 py-2 border-b border-[#2a2a2a] shrink-0">
          <p className="text-[10px] uppercase tracking-wider text-[#555] mb-1">핵심 요약</p>
          <ul className="space-y-0.5">
            {bullets.map((b, i) => (
              <li key={i} className="text-[11px] text-[#aaa] flex gap-1.5">
                <span className="text-[#555] shrink-0 mt-0.5">•</span>
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Highlight cards */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
        {highlights.map((hl, i) => (
          <HighlightCard
            key={i}
            highlight={hl}
            rank={i + 1}
            onPreview={() => previewHighlight(hl)}
            onCreateShorts={() => createShorts(hl)}
            creating={creating === hl.title}
          />
        ))}
      </div>
    </div>
  )
}

// ── Highlight card ─────────────────────────────────────────────────────────────

function HighlightCard({
  highlight: hl, rank, onPreview, onCreateShorts, creating
}: {
  highlight: Highlight; rank: number
  onPreview: () => void; onCreateShorts: () => void; creating: boolean
}) {
  const scoreColor = hl.score >= 0.85 ? '#2bc253' : hl.score >= 0.65 ? '#f5a623' : '#aaa'
  const scoreLabel = hl.score >= 0.85 ? '최상' : hl.score >= 0.65 ? '좋음' : '보통'

  return (
    <div className="bg-[#1f1f1f] border border-[#2e2e2e] rounded p-2.5 space-y-1.5">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[#555] text-[10px] shrink-0">#{rank}</span>
          <span className="text-[#ebebeb] text-[12px] font-medium truncate">{hl.title}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Star size={10} fill={scoreColor} stroke="none" />
          <span className="text-[10px] font-mono" style={{ color: scoreColor }}>
            {(hl.score * 100).toFixed(0)} — {scoreLabel}
          </span>
        </div>
      </div>

      {/* Time + duration */}
      <div className="flex items-center gap-3 text-[10px] text-[#666]">
        <span className="flex items-center gap-1">
          <Clock size={9} />
          {fmtSec(hl.start)} – {fmtSec(hl.end)}
        </span>
        <span className="flex items-center gap-1">
          <Film size={9} />
          {hl.duration.toFixed(0)}초
        </span>
      </div>

      {/* Reason */}
      <p className="text-[#555] text-[10px] italic leading-tight">{hl.reason}</p>

      {/* Actions */}
      <div className="flex gap-1.5 pt-0.5">
        <button onClick={onPreview}
          className="flex items-center gap-1 px-2 py-1 bg-[#2a2a2a] hover:bg-[#333] rounded text-[#999] text-[10px] transition-colors">
          <Play size={9} /> 미리보기
        </button>
        <button onClick={onCreateShorts} disabled={creating}
          className="flex items-center gap-1 px-2 py-1 bg-[#0078d4] hover:bg-[#006abc] disabled:opacity-50 rounded text-white text-[10px] font-medium transition-colors ml-auto">
          {creating ? <Loader2 size={9} className="animate-spin" /> : <Film size={9} />}
          쇼츠로 만들기
        </button>
      </div>
    </div>
  )
}

function fmtSec(s: number): string {
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${String(sec).padStart(2, '0')}`
}

function fmtDur(s: number): string {
  const m = Math.floor(s / 60)
  return m > 0 ? `${m}분` : `${s.toFixed(0)}초`
}
