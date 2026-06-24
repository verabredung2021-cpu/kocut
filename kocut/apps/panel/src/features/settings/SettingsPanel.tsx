// FILE: apps/panel/src/features/settings/SettingsPanel.tsx
import { useEffect, useState } from 'react'
import { Settings, Eye, EyeOff, Save, Cpu, FolderOpen } from 'lucide-react'
import ModelManager from './ModelManager'

interface SettingsData {
  anthropicKey: string
  pexelsKey: string
  giphyKey: string
  whisperModel: 'large-v3' | 'turbo'
  vadModel: 'silero' | 'webrtc'
  useGpu: boolean
  outputDir: string
}

const API_BASE = (window as any).__CUTBACK_API_URL__ || 'http://127.0.0.1:7860'

const defaultSettings: SettingsData = {
  anthropicKey: '',
  pexelsKey: '',
  giphyKey: '',
  whisperModel: 'large-v3',
  vadModel: 'silero',
  useGpu: true,
  outputDir: '~/.cutback/outputs',
}

export default function SettingsPanel() {
  const [settings, setSettings] = useState<SettingsData>(defaultSettings)
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({})
  const [saved, setSaved]       = useState(false)
  const [logs, setLogs]         = useState('')
  const [showLogs, setShowLogs] = useState(false)

  // Load from localStorage (CEP context)
  useEffect(() => {
    try {
      const stored = localStorage.getItem('cutback_settings')
      if (stored) setSettings({ ...defaultSettings, ...JSON.parse(stored) })
    } catch { /* ignore */ }
  }, [])

  function save() {
    localStorage.setItem('cutback_settings', JSON.stringify(settings))

    // Push to backend via env endpoint
    fetch(`${API_BASE}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        anthropic_api_key: settings.anthropicKey,
        pexels_api_key: settings.pexelsKey,
        giphy_api_key: settings.giphyKey,
        whisper_model: settings.whisperModel,
        vad_model: settings.vadModel,
        use_gpu: settings.useGpu,
        output_dir: settings.outputDir,
      }),
    }).catch(() => { /* backend may not have this route yet */ })

    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  function fetchLogs() {
    fetch(`${API_BASE}/logs`)
      .then(r => r.text())
      .then(setLogs)
      .catch(e => setLogs(`Error: ${e.message}`))
    setShowLogs(true)
  }

  const set = <K extends keyof SettingsData>(key: K) =>
    (val: SettingsData[K]) => setSettings(s => ({ ...s, [key]: val }))

  const toggleShow = (key: string) => setShowKeys(s => ({ ...s, [key]: !s[key] }))

  return (
    <div className="flex flex-col h-full overflow-y-auto px-3 py-3 gap-4">
      {/* API Keys */}
      <Section title="API 키">
        <KeyField label="Anthropic API Key" value={settings.anthropicKey}
          onChange={set('anthropicKey')} show={showKeys['anthropic']}
          onToggle={() => toggleShow('anthropic')} />
        <KeyField label="Pexels API Key" value={settings.pexelsKey}
          onChange={set('pexelsKey')} show={showKeys['pexels']}
          onToggle={() => toggleShow('pexels')} />
        <KeyField label="Giphy API Key" value={settings.giphyKey}
          onChange={set('giphyKey')} show={showKeys['giphy']}
          onToggle={() => toggleShow('giphy')} />
      </Section>

      {/* Model */}
      <Section title="모델">
        <SelectField label="Whisper 모델" value={settings.whisperModel}
          options={[
            { value: 'large-v3', label: 'Large v3 (최고 정확도, VRAM 10GB)' },
            { value: 'turbo',    label: 'Turbo (빠름, VRAM 6GB)' },
          ]}
          onChange={set('whisperModel')} />
        <SelectField label="VAD 모델" value={settings.vadModel}
          options={[
            { value: 'silero', label: 'Silero VAD (권장)' },
            { value: 'webrtc', label: 'WebRTC VAD (경량)' },
          ]}
          onChange={set('vadModel')} />
        <div className="flex items-center justify-between py-1.5">
          <label className="text-[11px] text-[#ccc] flex items-center gap-1.5">
            <Cpu size={11} className="text-[#666]" /> GPU 사용 (CUDA)
          </label>
          <button onClick={() => set('useGpu')(!settings.useGpu)}
            className={`relative w-9 h-5 rounded-full transition-colors ${settings.useGpu ? 'bg-[#0078d4]' : 'bg-[#3a3a3a]'}`}>
            <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${settings.useGpu ? 'left-4' : 'left-0.5'}`} />
          </button>
        </div>
      </Section>

      {/* Paths */}
      <Section title="경로">
        <div className="space-y-1">
          <label className="text-[10px] text-[#666] uppercase tracking-wider">출력 폴더</label>
          <div className="flex gap-1">
            <input value={settings.outputDir} onChange={e => set('outputDir')(e.target.value)}
              className="flex-1 bg-[#2e2e2e] border border-[#444] rounded px-2 py-1 text-[11px] text-[#ccc]" />
            <button className="p-1.5 bg-[#2e2e2e] hover:bg-[#3a3a3a] rounded border border-[#444] text-[#666]">
              <FolderOpen size={12} />
            </button>
          </div>
        </div>
      </Section>

      {/* Models */}
      <Section title="AI 모델">
        <ModelManager />
      </Section>

      {/* Debug */}
      <Section title="디버그">
        <div className="flex gap-2">
          <button onClick={fetchLogs}
            className="px-2 py-1 bg-[#2e2e2e] hover:bg-[#3a3a3a] rounded text-[11px] text-[#999] border border-[#444]">
            로그 보기
          </button>
          <button onClick={() => {
            fetch(`${API_BASE}/cache/clear`, { method: 'DELETE' }).catch(() => {})
          }}
            className="px-2 py-1 bg-[#2e2e2e] hover:bg-[#3a3a3a] rounded text-[11px] text-[#999] border border-[#444]">
            캐시 비우기
          </button>
        </div>
        {showLogs && (
          <pre className="mt-2 p-2 bg-[#111] rounded text-[10px] text-[#666] overflow-auto max-h-32 font-mono whitespace-pre-wrap">
            {logs || '(로그 없음)'}
          </pre>
        )}
      </Section>

      {/* Save */}
      <button onClick={save}
        className="flex items-center justify-center gap-1.5 py-2 bg-[#0078d4] hover:bg-[#006abc] rounded text-white text-[11px] font-medium transition-colors">
        <Save size={12} />
        {saved ? '✓ 저장됨' : '설정 저장'}
      </button>

      <p className="text-[#444] text-[10px] text-center">Cutback Clone v1.0.0</p>
    </div>
  )
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-[#555] mb-2">{title}</p>
      <div className="bg-[#1f1f1f] rounded border border-[#2a2a2a] px-3 py-2 space-y-2">
        {children}
      </div>
    </div>
  )
}

function KeyField({
  label, value, onChange, show, onToggle
}: {
  label: string; value: string
  onChange: (v: string) => void; show?: boolean; onToggle: () => void
}) {
  return (
    <div className="space-y-1">
      <label className="text-[10px] text-[#666]">{label}</label>
      <div className="flex gap-1">
        <input
          type={show ? 'text' : 'password'}
          value={value} onChange={e => onChange(e.target.value)}
          placeholder="sk-ant-…"
          className="flex-1 bg-[#2e2e2e] border border-[#444] rounded px-2 py-1 text-[11px] text-[#ccc] placeholder-[#444] font-mono"
        />
        <button onClick={onToggle} className="p-1.5 text-[#555] hover:text-[#aaa]">
          {show ? <EyeOff size={12} /> : <Eye size={12} />}
        </button>
      </div>
    </div>
  )
}

function SelectField<T extends string>({
  label, value, options, onChange
}: {
  label: string; value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className="text-[11px] text-[#ccc]">{label}</span>
      <select value={value} onChange={e => onChange(e.target.value as T)}
        className="bg-[#2e2e2e] border border-[#444] rounded px-2 py-0.5 text-[11px] text-[#ccc] max-w-[180px]">
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}
