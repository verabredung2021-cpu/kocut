// FILE: apps/panel/src/features/multicam/MulticamPanel.tsx
import { useCallback, useRef, useState } from 'react'
import { Camera, Loader2, Play, ChevronRight, Users } from 'lucide-react'
import { invoke } from '../../lib/jsx-bridge'
import * as api from '../../lib/api-client'
import type { SpeakerSegment, CutEntry, TrackMapping, SequenceInfo } from '../../shared/types'

interface Props {
  sequence: SequenceInfo | null
}

type Phase = 'idle' | 'extracting' | 'diarizing' | 'mapping' | 'planning' | 'preview' | 'applying' | 'done' | 'error'

const SPEAKER_COLORS = ['#0078d4', '#2bc253', '#f5a623', '#e84040', '#a78bfa', '#34d399']

interface TrackInfo {
  index: number
  trackIndex: number
  name: string
  clips: number
}

export default function MulticamPanel({ sequence }: Props) {
  const [phase,         setPhase]         = useState<Phase>('idle')
  const [errMsg,        setErrMsg]        = useState('')
  const [progress,      setProgress]      = useState(0)
  const [speakers,      setSpeakers]      = useState<string[]>([])
  const [diarization,   setDiarization]   = useState<SpeakerSegment[]>([])
  const [tracks,        setTracks]        = useState<TrackInfo[]>([])
  const [mapping,       setMapping]       = useState<TrackMapping>({})  // V1 → SPEAKER_00
  const [plan,          setPlan]          = useState<CutEntry[]>([])
  const [minShot,       setMinShot]       = useState(1200)
  const [wideFallback,  setWideFallback]  = useState('V3')
  const [dragSpeaker,   setDragSpeaker]   = useState<string | null>(null)
  const wavPathRef = useRef('')

  // ── Step 1: extract audio + diarize ───────────────────────────────────────

  const runDiarize = useCallback(async () => {
    if (!sequence) return
    setPhase('extracting')
    setProgress(0)
    setErrMsg('')

    try {
      // Get path via ExtendScript (has Folder.userData access)
      const audioDir = await invoke<string>('getAudioOutputDir')
      const outPath = `${audioDir}/${sequence.id}_multicam.wav`
      const audioJob = await invoke<{ jobID: string; outPath: string }>('renderSequenceAudio', sequence.id, outPath)
      wavPathRef.current = audioJob.outPath

      // Poll AME
      await new Promise<void>((resolve, reject) => {
        const iv = setInterval(async () => {
          const st = await invoke<{ status: string; progress: number }>('pollAudioJob', audioJob.jobID)
          setProgress(Math.round(st.progress))
          if (st.status === 'done') { clearInterval(iv); resolve() }
          if (st.status === 'error') { clearInterval(iv); reject(new Error('Export failed')) }
        }, 1000)
      })

      // Get track list from Premiere
      const trackInfo = await invoke<TrackInfo[]>('getDiarizationTrackInfo')
      setTracks(trackInfo)

      // Diarize
      setPhase('diarizing')
      const result = await api.diarize({ wav_path: wavPathRef.current })
      setDiarization(result.segments)
      setSpeakers(result.speakers)

      // Auto-init mapping: assign speakers to tracks in order
      const initMapping: TrackMapping = {}
      result.speakers.forEach((spk, i) => {
        if (i < trackInfo.length) {
          initMapping[`V${trackInfo[i].trackIndex}`] = spk
        }
      })
      // Last track = wide
      if (trackInfo.length > result.speakers.length) {
        const lastTrack = trackInfo[trackInfo.length - 1]
        initMapping[`V${lastTrack.trackIndex}`] = 'wide'
      }
      setMapping(initMapping)
      setPhase('mapping')

    } catch (e: any) {
      setErrMsg(e.message)
      setPhase('error')
    }
  }, [sequence])

  // ── Step 2: generate cut plan ─────────────────────────────────────────────

  const generatePlan = useCallback(async () => {
    setPhase('planning')
    try {
      const result = await api.planMulticam({
        diarization,
        mapping,
        min_shot_ms: minShot,
        wide_fallback: wideFallback,
      })
      setPlan(result.cuts)
      setPhase('preview')
    } catch (e: any) {
      setErrMsg(e.message)
      setPhase('error')
    }
  }, [diarization, mapping, minShot, wideFallback])

  // ── Step 3a: preview first 60s ────────────────────────────────────────────

  const applyPreview = useCallback(async () => {
    const previewPlan = plan.filter(c => c.start < 60)
    await invoke('applyMulticamCuts', JSON.stringify(previewPlan), JSON.stringify(mapping))
    await invoke('setPlayheadPosition', 0)
  }, [plan, mapping])

  // ── Step 3b: apply full plan ──────────────────────────────────────────────

  const applyFull = useCallback(async () => {
    setPhase('applying')
    try {
      await invoke('applyMulticamCuts', JSON.stringify(plan), JSON.stringify(mapping))
      setPhase('done')
    } catch (e: any) {
      setErrMsg(e.message)
      setPhase('error')
    }
  }, [plan, mapping])

  // ── Drag-and-drop track mapping ────────────────────────────────────────────

  function onDragStart(speakerId: string) { setDragSpeaker(speakerId) }
  function onDrop(trackLabel: string) {
    if (!dragSpeaker) return
    setMapping(prev => ({ ...prev, [trackLabel]: dragSpeaker }))
    setDragSpeaker(null)
  }
  function onDragOver(e: React.DragEvent) { e.preventDefault() }

  const speakerColor = (id: string) => SPEAKER_COLORS[speakers.indexOf(id) % SPEAKER_COLORS.length]

  const isRunning = ['extracting', 'diarizing', 'planning', 'applying'].includes(phase)

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#333] shrink-0">
        <button
          onClick={runDiarize}
          disabled={!sequence || isRunning}
          className="flex items-center gap-1.5 px-3 py-1 bg-[#0078d4] hover:bg-[#006abc] disabled:opacity-40 rounded text-white text-[11px] font-medium transition-colors"
        >
          {isRunning ? <Loader2 size={11} className="animate-spin" /> : <Users size={11} />}
          {phase === 'extracting' ? `추출 ${progress}%` : phase === 'diarizing' ? '분석 중…' : '화자 분리 시작'}
        </button>
      </div>

      {phase === 'error' && (
        <div className="mx-3 my-2 p-2 bg-[#3a1010] border border-[#5a2020] rounded text-[#e84040] text-[11px]">{errMsg}</div>
      )}

      {phase === 'idle' && (
        <div className="flex flex-col items-center justify-center flex-1 gap-2 text-[#444]">
          <Camera size={28} strokeWidth={1} />
          <p className="text-[11px]">화자 분리 → 트랙 매핑 → 자동 컷</p>
        </div>
      )}

      {/* Diarization timeline */}
      {diarization.length > 0 && (
        <div className="px-3 py-2 shrink-0">
          <p className="text-[#666] text-[10px] mb-1 uppercase tracking-wider">화자 타임라인</p>
          <DiarizationBar segments={diarization} speakers={speakers} />
        </div>
      )}

      {/* Speaker → Track mapping */}
      {(phase === 'mapping' || phase === 'preview' || phase === 'planning' || phase === 'done') && (
        <div className="px-3 pb-2 shrink-0">
          <p className="text-[#666] text-[10px] mb-2 uppercase tracking-wider">트랙 매핑</p>

          {/* Draggable speakers */}
          <div className="flex flex-wrap gap-1.5 mb-3">
            {speakers.map(spk => (
              <div
                key={spk}
                draggable
                onDragStart={() => onDragStart(spk)}
                className="flex items-center gap-1 px-2 py-1 rounded cursor-grab text-[11px] font-mono"
                style={{ background: speakerColor(spk) + '33', border: `1px solid ${speakerColor(spk)}66`, color: speakerColor(spk) }}
              >
                <span className="w-2 h-2 rounded-full" style={{ background: speakerColor(spk) }} />
                {spk}
              </div>
            ))}
            <div
              draggable
              onDragStart={() => onDragStart('wide')}
              className="flex items-center gap-1 px-2 py-1 rounded cursor-grab text-[11px] bg-[#333] text-[#999] border border-[#444]"
            >
              와이드 (기본)
            </div>
          </div>

          {/* Track drop zones */}
          <div className="space-y-1">
            {tracks.map(track => {
              const label = `V${track.trackIndex}`
              const assignedSpk = mapping[label] || '—'
              const color = assignedSpk !== '—' && assignedSpk !== 'wide'
                ? speakerColor(assignedSpk)
                : '#555'
              return (
                <div
                  key={label}
                  onDrop={() => onDrop(label)}
                  onDragOver={onDragOver}
                  className="flex items-center justify-between px-2 py-1.5 rounded border border-dashed border-[#3a3a3a] bg-[#1f1f1f] hover:border-[#0078d4] transition-colors"
                >
                  <span className="text-[11px] font-mono text-[#aaa]">{label} — {track.name}</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded" style={{ color, background: color + '22' }}>
                    {assignedSpk}
                  </span>
                </div>
              )
            })}
          </div>

          {/* Min shot + wide fallback */}
          <div className="flex gap-2 mt-2">
            <label className="flex items-center gap-1 text-[11px] text-[#666]">
              최소 컷
              <input type="number" value={minShot} onChange={e => setMinShot(Number(e.target.value))}
                min={200} max={5000} step={100}
                className="w-16 bg-[#2e2e2e] border border-[#444] rounded px-1 py-0.5 text-[11px] text-[#ccc] ml-1"
              />
              ms
            </label>
            <label className="flex items-center gap-1 text-[11px] text-[#666]">
              와이드 트랙
              <select value={wideFallback} onChange={e => setWideFallback(e.target.value)}
                className="bg-[#2e2e2e] border border-[#444] rounded px-1 py-0.5 text-[11px] text-[#ccc] ml-1"
              >
                {tracks.map(t => <option key={t.trackIndex} value={`V${t.trackIndex}`}>V{t.trackIndex}</option>)}
              </select>
            </label>
          </div>
        </div>
      )}

      {/* Cut plan preview */}
      {plan.length > 0 && (
        <div className="flex-1 overflow-y-auto px-3 pb-2 border-t border-[#333] mt-1">
          <p className="text-[#666] text-[10px] mt-2 mb-1 uppercase tracking-wider">컷 플랜 — {plan.length}개</p>
          {plan.slice(0, 50).map((cut, i) => (
            <div key={i} className="flex items-center gap-2 py-0.5 text-[11px] border-b border-[#2a2a2a]">
              <span className="font-mono text-[#666] w-20">{fmtSec(cut.start)}→{fmtSec(cut.end)}</span>
              <span className="font-mono px-1.5 py-0.5 rounded text-[10px]"
                style={{ color: speakerColor(cut.speaker_id), background: speakerColor(cut.speaker_id) + '22' }}>
                V{cut.target_track}
              </span>
              <span className="text-[#555] text-[10px]">{cut.speaker_id}</span>
            </div>
          ))}
          {plan.length > 50 && <p className="text-[#555] text-[10px] mt-1">+ {plan.length - 50}개 더…</p>}
        </div>
      )}

      {/* Action buttons */}
      <div className="border-t border-[#333] px-3 py-2 shrink-0 flex gap-2">
        {phase === 'mapping' && (
          <button onClick={generatePlan}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-[#0078d4] hover:bg-[#006abc] rounded text-white text-[11px] font-medium transition-colors">
            <ChevronRight size={12} /> 컷 플랜 생성
          </button>
        )}
        {phase === 'preview' && (
          <>
            <button onClick={applyPreview}
              className="flex items-center gap-1 px-3 py-2 bg-[#2e2e2e] hover:bg-[#3a3a3a] rounded text-[#ccc] text-[11px] transition-colors">
              <Play size={11} /> 60초 미리보기
            </button>
            <button onClick={applyFull}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-[#2bc253] hover:bg-[#23a045] rounded text-white text-[11px] font-medium transition-colors">
              <Camera size={11} /> 전체 적용
            </button>
          </>
        )}
        {phase === 'done' && (
          <p className="text-[#2bc253] text-[11px] py-2">✓ {plan.length}개 컷 적용 완료</p>
        )}
      </div>
    </div>
  )
}

// ── Diarization bar ────────────────────────────────────────────────────────────

const SPEAKER_COLORS = ['#0078d4', '#2bc253', '#f5a623', '#e84040', '#a78bfa', '#34d399']

function DiarizationBar({ segments, speakers }: { segments: SpeakerSegment[]; speakers: string[] }) {
  const duration = segments.length ? segments[segments.length - 1].end : 1
  return (
    <div className="relative h-5 rounded overflow-hidden bg-[#1a1a1a]">
      {segments.map((seg, i) => {
        const left  = (seg.start / duration) * 100
        const width = ((seg.end - seg.start) / duration) * 100
        const color = SPEAKER_COLORS[speakers.indexOf(seg.speaker_id) % SPEAKER_COLORS.length]
        return (
          <div key={i} className="absolute h-full" title={`${seg.speaker_id}\n${fmtSec(seg.start)}–${fmtSec(seg.end)}`}
            style={{ left: `${left}%`, width: `${width}%`, background: color + 'cc' }} />
        )
      })}
    </div>
  )
}

function fmtSec(s: number): string {
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${String(sec).padStart(2, '0')}`
}
