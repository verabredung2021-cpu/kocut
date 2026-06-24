import { useCallback, useEffect, useRef, useState } from 'react'
import { invoke } from '../../lib/jsx-bridge'
import * as api from '../../lib/api-client'

type Phase = 'idle' | 'reading' | 'transcribing' | 'splitting' | 'done' | 'error'
type WhisperModel = 'large-v3' | 'turbo'
type SubtitleLang = 'ko' | 'en' | 'ja'

type TranscriptWord = {
  start: number
  end: number
  word: string
  prob: number
  deleted: boolean
}

type Subtitle = { start: number; end: number; text: string }

type Props = { sequence: any | null }

function fmt(t: number): string {
  const m = Math.floor(t / 60)
  const s = Math.max(0, t - m * 60)
  return `${m}:${s.toFixed(1).padStart(4, '0')}`
}

function mergeWordCuts(words: TranscriptWord[]): { in: number; out: number }[] {
  const sorted = words.slice().sort((a, b) => a.start - b.start)
  if (!sorted.length) return []
  const cuts: { in: number; out: number }[] = []
  let cur = { in: sorted[0].start, out: sorted[0].end }
  for (const w of sorted.slice(1)) {
    if (w.start <= cur.out + 0.08) cur.out = Math.max(cur.out, w.end)
    else { cuts.push(cur); cur = { in: w.start, out: w.end } }
  }
  cuts.push(cur)
  return cuts
}

function fallbackSubtitlesFromSegments(segments: any[]): Subtitle[] {
  return segments.map((s) => ({ start: Number(s.start || 0), end: Number(s.end || 0), text: String(s.text || '').trim() }))
    .filter((s) => s.text)
}

export default function TranscribePanel({ sequence }: Props) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [model, setModel] = useState<WhisperModel>('large-v3')
  const [errMsg, setErrMsg] = useState('')
  const [words, setWords] = useState<TranscriptWord[]>([])
  const [subtitles, setSubtitles] = useState<Subtitle[]>([])
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [subtitleLang, setSubtitleLang] = useState<SubtitleLang>('ko')
  const [manifestInfo, setManifestInfo] = useState<string>('')
  const dragStart = useRef<number | null>(null)

  const busy = phase === 'reading' || phase === 'transcribing' || phase === 'splitting'

  const startTranscribe = useCallback(async () => {
    if (!sequence) {
      setErrMsg('Open a Premiere timeline sequence first.')
      setPhase('error')
      return
    }

    setPhase('reading')
    setErrMsg('')
    setWords([])
    setSubtitles([])
    setManifestInfo('')

    try {
      const sequenceID = String(sequence.sequenceID || sequence.id || '')
      const manifest = await invoke<any>('getActiveSequenceAudioManifest', sequenceID)
      if (!manifest || manifest.error) {
        throw new Error(manifest?.error || 'Premiere returned no sequence audio manifest.')
      }
      if (!Array.isArray(manifest.clips) || manifest.clips.length === 0) {
        throw new Error('The active sequence has no readable audio clips.')
      }
      setManifestInfo(`${manifest.sequenceName || sequence.name || 'Sequence'} · ${manifest.clips.length} source clip(s) · direct media decode`)

      setPhase('transcribing')
      const txRes = await api.transcribeSequence({
        sequence: manifest,
        language: 'ko',
        model,
        vad_filter: true,
        word_timestamps: true,
      })

      const flat: TranscriptWord[] = []
      for (const seg of txRes.segments as any[]) {
        const ws = Array.isArray(seg.words) ? seg.words : []
        if (ws.length) {
          for (const w of ws) {
            flat.push({
              start: Number(w.start || 0),
              end: Number(w.end || 0),
              word: String(w.word || ''),
              prob: Number(w.prob || 0),
              deleted: false,
            })
          }
        } else if (seg.text) {
          flat.push({ start: Number(seg.start || 0), end: Number(seg.end || 0), word: String(seg.text), prob: 1, deleted: false })
        }
      }
      setWords(flat)

      setPhase('splitting')
      try {
        const split = await api.splitSubtitles(txRes.segments as any)
        setSubtitles(split as any)
      } catch {
        setSubtitles(fallbackSubtitlesFromSegments(txRes.segments as any))
      }

      setPhase('done')
    } catch (e: any) {
      setErrMsg(e?.message || String(e))
      setPhase('error')
    }
  }, [sequence, model])

  function onWordDown(idx: number) {
    dragStart.current = idx
    setSelected(new Set([idx]))
  }

  function onWordEnter(idx: number) {
    if (dragStart.current === null) return
    const a = Math.min(dragStart.current, idx)
    const b = Math.max(dragStart.current, idx)
    const next = new Set<number>()
    for (let i = a; i <= b; i++) next.add(i)
    setSelected(next)
  }

  function onMouseUp() { dragStart.current = null }

  const deleteSelected = useCallback(async () => {
    const target = words.filter((w, idx) => selected.has(idx) && !w.deleted)
    if (!target.length) return
    const cuts = mergeWordCuts(target)
    setWords((prev) => prev.map((w, idx) => selected.has(idx) ? { ...w, deleted: true } : w))
    setSelected(new Set())
    for (const cut of cuts.slice().reverse()) {
      await invoke('rippleDeleteRange', cut.in, cut.out)
    }
    if (cuts[0]) await invoke('setPlayheadPosition', cuts[0].in)
  }, [words, selected])

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.key === 'Delete' || ev.key === 'Backspace') && selected.size) {
        ev.preventDefault()
        deleteSelected()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected, deleteSelected])

  async function createSubtitleTracks() {
    if (!subtitles.length) return
    await invoke('createCaptionTrack', JSON.stringify(subtitles), 'ko', 2)
    if (subtitleLang !== 'ko') {
      const translated = await api.translateSubtitles(subtitles as any, subtitleLang)
      await invoke('createCaptionTrack', JSON.stringify(translated), subtitleLang, 3)
    }
  }

  const activeWords = words.filter((w) => !w.deleted)

  return (
    <div className="flex flex-col h-full text-[12px]" onMouseUp={onMouseUp}>
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#333]">
        <select value={model} onChange={(e) => setModel(e.target.value as WhisperModel)} disabled={busy}
          className="bg-[#2e2e2e] border border-[#444] rounded px-2 py-1 text-[#ddd]">
          <option value="large-v3">Large v3 (accurate)</option>
          <option value="turbo">Turbo (fast)</option>
        </select>
        <button onClick={startTranscribe} disabled={!sequence || busy}
          className="px-3 py-1 rounded bg-[#0078d4] disabled:opacity-40 text-white">
          {phase === 'reading' ? 'Reading Premiere timeline...' : phase === 'transcribing' ? 'Transcribing...' : phase === 'splitting' ? 'Splitting subtitles...' : 'Make transcript'}
        </button>
        {subtitles.length > 0 && (
          <>
            <select value={subtitleLang} onChange={(e) => setSubtitleLang(e.target.value as SubtitleLang)}
              className="bg-[#2e2e2e] border border-[#444] rounded px-2 py-1 text-[#ddd]">
              <option value="ko">KO</option>
              <option value="en">EN</option>
              <option value="ja">JA</option>
            </select>
            <button onClick={createSubtitleTracks} className="px-3 py-1 rounded bg-[#2b8a3e] text-white">Create captions</button>
          </>
        )}
      </div>

      {manifestInfo && <div className="px-3 py-2 bg-[#102a14] border-b border-[#245a2a] text-[#66d17a]">{manifestInfo}</div>}
      {errMsg && <div className="m-3 p-3 bg-[#3a1010] border border-[#6a2020] rounded text-[#ff7777] whitespace-pre-wrap">{errMsg}</div>}

      <div className="flex-1 overflow-auto p-3 leading-8 select-none">
        {!words.length && !errMsg && (
          <div className="text-[#888]">
            KoCut now reads the active Premiere sequence directly. No AME render or WAV export is used.
          </div>
        )}
        {activeWords.map((w, idx) => {
          const realIdx = words.indexOf(w)
          const isSel = selected.has(realIdx)
          return (
            <span key={`${w.start}-${idx}`} title={`${fmt(w.start)} - ${fmt(w.end)}`}
              onMouseDown={() => onWordDown(realIdx)} onMouseEnter={() => onWordEnter(realIdx)}
              onMouseOver={() => invoke('setPlayheadPosition', w.start).catch(() => {})}
              className={`inline-block px-1 mx-0.5 rounded cursor-pointer ${isSel ? 'bg-[#0078d4] text-white' : 'hover:bg-[#333]'}`}>
              {w.word}
            </span>
          )
        })}
      </div>

      {phase === 'done' && (
        <div className="px-3 py-2 border-t border-[#333] text-[#999]">
          {activeWords.length} words · drag words and press Delete to ripple-delete on the active Premiere sequence.
        </div>
      )}
    </div>
  )
}