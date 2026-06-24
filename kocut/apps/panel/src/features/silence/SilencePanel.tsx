// FILE: apps/panel/src/features/silence/SilencePanel.tsx
import { useCallback, useEffect, useRef, useState } from 'react'
import { Scissors, Loader2, Play, Zap, SlidersIcon as SliderIcon } from 'lucide-react'
import WaveSurfer from 'wavesurfer.js'
import { invoke } from '../../lib/jsx-bridge'
import * as api from '../../lib/api-client'
import type { CutRange, SoundEvent, SequenceInfo } from '../../shared/types'

interface Props {
  sequence: SequenceInfo | null
}

type Phase = 'idle' | 'extracting' | 'analyzing' | 'ready' | 'applying' | 'done' | 'error'

export default function SilencePanel({ sequence }: Props) {
  const waveRef    = useRef<HTMLDivElement>(null)
  const wsRef      = useRef<WaveSurfer | null>(null)
  const wavPathRef = useRef<string>('')

  const [phase,        setPhase]        = useState<Phase>('idle')
  const [errMsg,       setErrMsg]       = useState('')
  const [cuts,         setCuts]         = useState<CutRange[]>([])
  const [preserved,    setPreserved]    = useState<SoundEvent[]>([])
  const [stats,        setStats]        = useState<Record<string, number>>({})
  const [padding,      setPadding]      = useState(120)
  const [minSilence,   setMinSilence]   = useState(400)
  const [vadThreshold, setVadThreshold] = useState(0.5)
  const [preserveEvts, setPreserveEvts] = useState(true)
  const [progress,     setProgress]     = useState(0)

  // ── Init WaveSurfer ────────────────────────────────────────────────────────

  useEffect(() => {
    if (!waveRef.current) return
    wsRef.current = WaveSurfer.create({
      container: waveRef.current,
      waveColor: '#3a3a3a',
      progressColor: '#0078d4',
      cursorColor: '#0078d4',
      height: 64,
      normalize: true,
      interact: false,
    })
    return () => { wsRef.current?.destroy() }
  }, [])

  // Draw cut regions onto wavesurfer
  useEffect(() => {
    if (!wsRef.current || !wsRef.current.getDuration()) return
    // Remove all regions (wavesurfer 7+ does not have regions plugin built-in;
    // we draw as canvas overlay instead — see renderCutOverlay())
  }, [cuts, preserved])

  // ── Analyse pipeline ───────────────────────────────────────────────────────

  const analyse = useCallback(async () => {
    if (!sequence) return
    setPhase('extracting')
    setProgress(0)
    setErrMsg('')
    setCuts([])

    try {
      // Export audio
      // Get path via ExtendScript
      const audioDir = await invoke<string>('getAudioOutputDir')
      const outPath = `${audioDir}/${sequence.id}_silence.wav`
      const audioJob = await invoke<{ jobID: string; outPath: string }>('renderSequenceAudio', sequence.id, outPath)
      wavPathRef.current = audioJob.outPath

      // Poll AME
      await new Promise<void>((resolve, reject) => {
        const iv = setInterval(async () => {
          const st = await invoke<{ status: string; progress: number }>('pollAudioJob', audioJob.jobID)
          setProgress(Math.round(st.progress))
          if (st.status === 'done') { clearInterval(iv); resolve() }
          if (st.status === 'error') { clearInterval(iv); reject(new Error('Audio export failed')) }
        }, 1000)
      })

      // Load waveform
      await wsRef.current?.load(wavPathRef.current)

      // VAD + sound event detection
      setPhase('analyzing')
      const result = await api.detectSilence({
        wav_path: wavPathRef.current,
        padding_ms: padding,
        min_silence_ms: minSilence,
        preserve_events: preserveEvts,
        vad_threshold: vadThreshold,
      })

      setCuts(result.cuts)
      setPreserved(result.preserved_events)
      setStats(result.stats)
      setPhase('ready')

    } catch (e: any) {
      setErrMsg(e.message ?? 'Error')
      setPhase('error')
    }
  }, [sequence, padding, minSilence, vadThreshold, preserveEvts])

  // ── Apply cuts to timeline ─────────────────────────────────────────────────

  const applyCuts = useCallback(async () => {
    if (!cuts.length) return
    setPhase('applying')
    try {
      await invoke('rippleDeleteRanges', JSON.stringify(cuts.map(c => ({ in: c.start, out: c.end }))))
      setPhase('done')
    } catch (e: any) {
      setErrMsg(e.message)
      setPhase('error')
    }
  }, [cuts])

  // ── Render cut overlay on waveform canvas ──────────────────────────────────

  function renderCutOverlay() {
    // Simplified: show a text summary instead of canvas overlay
    // Full canvas implementation would use requestAnimationFrame + 2D context
    const duration = wsRef.current?.getDuration() ?? 1
    return cuts.map((cut, i) => {
      const left  = (cut.start / duration) * 100
      const width = ((cut.end - cut.start) / duration) * 100
      return (
        <div
          key={i}
          className="absolute top-0 h-full bg-[#e84040]/30 border-l border-r border-[#e84040]/60"
          style={{ left: `${left}%`, width: `${width}%` }}
          title={`${cut.start.toFixed(2)}s – ${cut.end.toFixed(2)}s (${cut.duration.toFixed(2)}s)`}
        />
      )
    })
  }

  const isRunning = phase === 'extracting' || phase === 'analyzing' || phase === 'applying'

  return (
    <div className="flex flex-col h-full">
      {/* Controls */}
      <div className="px-3 py-2 border-b border-[#333] space-y-2 shrink-0">
        {/* Sliders */}
        <SliderRow label="패딩" unit="ms" value={padding} min={0} max={500} step={10}
          onChange={setPadding} disabled={isRunning} />
        <SliderRow label="최소 무음" unit="ms" value={minSilence} min={100} max={2000} step={50}
          onChange={setMinSilence} disabled={isRunning} />
        <SliderRow label="VAD 민감도" unit="" value={vadThreshold} min={0.1} max={0.9} step={0.05}
          onChange={setVadThreshold} disabled={isRunning} decimals={2} />

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-[#999] cursor-pointer">
            <input
              type="checkbox"
              checked={preserveEvts}
              onChange={e => setPreserveEvts(e.target.checked)}
              disabled={isRunning}
              className="accent-[#0078d4]"
            />
            웃음/박수 보존
          </label>
          <button
            onClick={analyse}
            disabled={!sequence || isRunning}
            className="ml-auto flex items-center gap-1.5 px-3 py-1 bg-[#0078d4] hover:bg-[#006abc] disabled:opacity-40 rounded text-white text-[11px] font-medium transition-colors"
          >
            {isRunning && phase !== 'applying' ? <Loader2 size={11} className="animate-spin" /> : <Zap size={11} />}
            {phase === 'extracting' ? `추출 ${progress}%` : phase === 'analyzing' ? '분석 중…' : '분석 시작'}
          </button>
        </div>
      </div>

      {/* Waveform + overlay */}
      <div className="relative mx-3 my-2 rounded overflow-hidden shrink-0">
        <div ref={waveRef} className="w-full" />
        {(phase === 'ready' || phase === 'done') && (
          <div className="absolute inset-0 pointer-events-none">
            {renderCutOverlay()}
          </div>
        )}
      </div>

      {/* Stats */}
      {phase === 'ready' && stats.cuts_count !== undefined && (
        <div className="px-3 pb-1 shrink-0">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="컷 수"  value={String(stats.cuts_count)} />
            <Stat label="침묵"   value={`${Math.round(stats.silence_ratio * 100)}%`} />
            <Stat label="보존"   value={String(stats.preserved_count)} color="#f5a623" />
          </div>
        </div>
      )}

      {/* Cut list preview */}
      <div className="flex-1 overflow-y-auto px-3 pb-2">
        {phase === 'idle' && (
          <Empty icon={<Scissors size={28} strokeWidth={1} />} text="분석 버튼을 눌러 무음 구간을 감지하세요" />
        )}
        {phase === 'error' && (
          <div className="p-2 bg-[#3a1010] border border-[#5a2020] rounded text-[#e84040] text-[11px]">{errMsg}</div>
        )}
        {phase === 'done' && (
          <div className="flex items-center gap-1.5 text-[#2bc253] text-[12px] py-2">
            <Scissors size={13} /> {cuts.length}개 구간 컷 완료
          </div>
        )}
        {(phase === 'ready') && cuts.map((cut, i) => (
          <div key={i} className="flex items-center justify-between py-1 border-b border-[#2a2a2a] text-[11px]">
            <span className="font-mono text-[#aaa]">
              {fmtSec(cut.start)} → {fmtSec(cut.end)}
            </span>
            <span className="text-[#e84040]">-{cut.duration.toFixed(2)}s</span>
          </div>
        ))}
      </div>

      {/* Apply button */}
      {phase === 'ready' && cuts.length > 0 && (
        <div className="border-t border-[#333] px-3 py-2 shrink-0">
          <button
            onClick={applyCuts}
            disabled={phase !== 'ready'}
            className="w-full flex items-center justify-center gap-1.5 py-2 bg-[#2bc253] hover:bg-[#23a045] disabled:opacity-40 rounded text-white text-[12px] font-medium transition-colors"
          >
            <Scissors size={12} />
            {cuts.length}개 무음 구간 적용
          </button>
        </div>
      )}
    </div>
  )
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function SliderRow({
  label, unit, value, min, max, step, onChange, disabled, decimals = 0
}: {
  label: string; unit: string; value: number; min: number; max: number; step: number
  onChange: (v: number) => void; disabled?: boolean; decimals?: number
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[#666] text-[11px] w-20 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        disabled={disabled}
        className="flex-1 accent-[#0078d4] h-1"
      />
      <span className="text-[#aaa] text-[11px] w-14 text-right shrink-0">
        {decimals > 0 ? value.toFixed(decimals) : value}{unit}
      </span>
    </div>
  )
}

function Stat({ label, value, color = '#ebebeb' }: { label: string; value: string; color?: string }) {
  return (
    <div className="bg-[#242424] rounded p-2 text-center">
      <div className="text-[#555] text-[10px]">{label}</div>
      <div className="font-mono text-[13px] font-semibold" style={{ color }}>{value}</div>
    </div>
  )
}

function Empty({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-32 gap-2 text-[#444]">
      {icon}
      <p className="text-[11px] text-center">{text}</p>
    </div>
  )
}

function fmtSec(s: number): string {
  const m = Math.floor(s / 60)
  const sec = (s % 60).toFixed(1)
  return `${m}:${sec.padStart(4, '0')}`
}
