// @ts-nocheck
import { useCallback, useEffect, useState } from 'react'
import { invoke } from './lib/jsx-bridge'
import { health } from './lib/api-client'
import TranscribePanel from './features/transcribe/TranscribePanel'
import SilencePanel from './features/silence/SilencePanel'
import MulticamPanel from './features/multicam/MulticamPanel'
import ImagePanel from './features/image/ImagePanel'
import HighlightsPanel from './features/highlights/HighlightsPanel'
import SettingsPanel from './features/settings/SettingsPanel'

const TABS = [
  { id: 'transcribe', label: 'Transcript' },
  { id: 'silence', label: 'Silence' },
  { id: 'multicam', label: 'Multicam' },
  { id: 'image', label: 'Image' },
  { id: 'highlights', label: 'Highlights' },
  { id: 'settings', label: 'Settings' },
]

function asText(value) {
  if (value === null || value === undefined) return ''
  return String(value)
}

function asNumber(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function normalizeSequence(value) {
  if (!value || typeof value !== 'object') return null
  if (value.error) return null
  if (value.info) return normalizeSequence(value.info)
  if (value.sequence) return normalizeSequence(value.sequence)

  const sequenceID = asText(value.sequenceID)
  const id = asText(value.id) || sequenceID || asText(value.name)
  const name = asText(value.name) || id || 'Sequence'
  if (!id && !name) return null

  return {
    id: id || name,
    sequenceID: sequenceID || undefined,
    name,
    duration: asNumber(value.duration),
    frameRate: asNumber(value.frameRate),
    width: asNumber(value.width),
    height: asNumber(value.height),
    videoTracks: value.videoTracks === undefined ? undefined : asNumber(value.videoTracks),
    audioTracks: value.audioTracks === undefined ? undefined : asNumber(value.audioTracks),
    source: value.source === undefined ? undefined : asText(value.source),
    debug: value.debug,
  }
}

function normalizeSequenceList(value) {
  const raw = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray(value.sequences)
      ? value.sequences
      : []

  return raw.map(normalizeSequence).filter(Boolean)
}

function sequenceKey(sequence) {
  if (!sequence) return ''
  return asText(sequence.sequenceID) || asText(sequence.id) || asText(sequence.name)
}

export default function App() {
  const [activeTab, setActiveTab] = useState('transcribe')
  const [apiOnline, setApiOnline] = useState(null)
  const [sequence, setSequence] = useState(null)
  const [sequences, setSequences] = useState([])
  const [selectedSequenceId, setSelectedSequenceId] = useState('')
  const [sequenceError, setSequenceError] = useState('')

  const refreshHealth = useCallback(() => {
    health().then(() => setApiOnline(true)).catch(() => setApiOnline(false))
  }, [])

  const refreshSequence = useCallback(async () => {
    const errors = []

    try {
      const listPayload = await invoke('listProjectSequences')
      const list = normalizeSequenceList(listPayload)
      setSequences(list)
      if (!selectedSequenceId && list.length > 0) {
        setSelectedSequenceId(sequenceKey(list[0]))
      }
    } catch (err) {
      errors.push('listProjectSequences: ' + (err && err.message ? err.message : String(err)))
    }

    try {
      const activePayload = await invoke('getSequenceInfo')
      const active = normalizeSequence(activePayload)
      if (active) {
        setSequence(active)
        setSelectedSequenceId(sequenceKey(active))
        setSequenceError('')
        return
      }
    } catch (err) {
      errors.push('getSequenceInfo: ' + (err && err.message ? err.message : String(err)))
    }

    setSequence(null)
    setSequenceError(errors.join('\n'))
  }, [selectedSequenceId])

  useEffect(() => {
    refreshHealth()
    const timer = window.setInterval(refreshHealth, 5000)
    return () => window.clearInterval(timer)
  }, [refreshHealth])

  useEffect(() => {
    refreshSequence()
    const timer = window.setInterval(refreshSequence, 2500)
    return () => window.clearInterval(timer)
  }, [refreshSequence])

  async function bindSelectedSequence() {
    if (!selectedSequenceId) return
    try {
      let payload = null
      try {
        payload = await invoke('setWorkingSequence', selectedSequenceId)
      } catch (_) {
        payload = await invoke('setKocutSequence', selectedSequenceId)
      }

      const chosen = normalizeSequence(payload) || sequences.find((item) => sequenceKey(item) === selectedSequenceId)
      if (!chosen) throw new Error('Premiere did not return the selected sequence.')
      setSequence(chosen)
      setSelectedSequenceId(sequenceKey(chosen))
      setSequenceError('')
    } catch (err) {
      setSequence(null)
      setSequenceError(err && err.message ? err.message : String(err))
    }
  }

  function renderPanel() {
    if (activeTab === 'transcribe') return <TranscribePanel sequence={sequence} />
    if (activeTab === 'silence') return <SilencePanel sequence={sequence} />
    if (activeTab === 'multicam') return <MulticamPanel sequence={sequence} />
    if (activeTab === 'image') return <ImagePanel sequence={sequence} />
    if (activeTab === 'highlights') return <HighlightsPanel sequence={sequence} />
    return <SettingsPanel />
  }

  return (
    <div className="flex flex-col h-screen bg-[#1a1a1a] text-[#ebebeb] font-['Inter',sans-serif] text-[13px] select-none overflow-hidden">
      <header className="flex items-center justify-between px-3 py-2 border-b border-[#333] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[#2bc253] font-bold tracking-wider text-xs uppercase">KoCut</span>
          {sequence ? (
            <span className="text-[#999] text-[11px] truncate max-w-[220px]" title={sequence.name}>
              {sequence.name}
            </span>
          ) : (
            <span className="text-[#777] text-[11px]">No sequence</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="px-1 py-0.5 text-[#777] hover:text-[#ddd]"
            onClick={() => { refreshHealth(); refreshSequence() }}
            title="Refresh"
          >
            Refresh
          </button>
          <span className={`w-1.5 h-1.5 rounded-full ${apiOnline === null ? 'bg-[#666]' : apiOnline ? 'bg-[#2bc253]' : 'bg-[#e84040]'}`} />
          <span className="text-[#666] text-[11px]">{apiOnline === null ? '...' : apiOnline ? 'online' : 'offline'}</span>
        </div>
      </header>

      <nav className="flex border-b border-[#333] shrink-0">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 py-2 text-[10px] transition-colors ${activeTab === tab.id ? 'text-[#2bc253] border-b-2 border-[#2bc253] -mb-px' : 'text-[#666] hover:text-[#aaa]'}`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {!sequence && activeTab !== 'settings' ? (
        <div className="px-3 py-2 bg-[#2a2400] border-b border-[#554400] text-[#f5a623] text-[11px] shrink-0 space-y-2">
          <div>KoCut could not detect the active Premiere sequence. Click the timeline tab, press Refresh, or choose a sequence below.</div>
          {sequences.length > 0 ? (
            <div className="flex items-center gap-2">
              <select
                value={selectedSequenceId}
                onChange={(event) => setSelectedSequenceId(event.target.value)}
                className="min-w-0 flex-1 bg-[#1e1e1e] border border-[#555] rounded px-2 py-1 text-[#ddd]"
              >
                {sequences.map((item) => (
                  <option key={sequenceKey(item)} value={sequenceKey(item)}>{item.name}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={bindSelectedSequence}
                disabled={!selectedSequenceId}
                className="px-2 py-1 bg-[#2bc253] text-black rounded disabled:opacity-40"
              >
                Use
              </button>
            </div>
          ) : (
            <div>No project sequence was returned by Premiere JSX.</div>
          )}
          {sequenceError ? (
            <details className="text-[#b38a00]">
              <summary>debug</summary>
              <pre className="whitespace-pre-wrap break-all text-[10px] max-h-24 overflow-auto">{sequenceError}</pre>
            </details>
          ) : null}
        </div>
      ) : null}

      {sequence && activeTab !== 'settings' ? (
        <div className="px-3 py-1 bg-[#162a16] border-b border-[#254425] text-[#8fdc8f] text-[10px] shrink-0">
          Working sequence: {sequence.name}
        </div>
      ) : null}

      <main className="flex-1 overflow-hidden">{renderPanel()}</main>
    </div>
  )
}
