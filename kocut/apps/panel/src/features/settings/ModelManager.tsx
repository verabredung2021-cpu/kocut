// FILE: apps/panel/src/features/settings/ModelManager.tsx
// Shows installed/missing ML models with download buttons.
import { useEffect, useState } from 'react'
import { Download, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'

const API_BASE = (window as any).__CUTBACK_API_URL__ || 'http://127.0.0.1:7860'

interface ModelStatus {
  key: string
  description: string
  size_gb: number
  installed: boolean
  auto_download: boolean
}

export default function ModelManager() {
  const [models, setModels]       = useState<ModelStatus[]>([])
  const [loading, setLoading]     = useState(true)
  const [downloading, setDownloading] = useState<string | null>(null)

  useEffect(() => {
    fetchStatus()
  }, [])

  async function fetchStatus() {
    try {
      const res = await fetch(`${API_BASE}/models`)
      const data = await res.json()
      setModels(data)
    } catch { /* backend offline */ }
    finally { setLoading(false) }
  }

  async function downloadModel(key: string) {
    setDownloading(key)
    try {
      await fetch(`${API_BASE}/models/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_key: key }),
      })
      // Poll until installed
      for (let i = 0; i < 120; i++) {
        await new Promise(r => setTimeout(r, 5000))
        await fetchStatus()
        const m = models.find(m => m.key === key)
        if (m?.installed) break
      }
    } finally {
      setDownloading(null)
    }
  }

  if (loading) {
    return <div className="flex items-center gap-1.5 text-[#555] text-[11px] py-2">
      <Loader2 size={11} className="animate-spin" /> 모델 상태 로드 중…
    </div>
  }

  const userModels = models.filter(m => !m.auto_download)

  if (!userModels.length) return null

  return (
    <div className="space-y-2">
      {userModels.map(m => (
        <div key={m.key}
          className="flex items-center justify-between py-1.5 px-2 bg-[#1a1a1a] rounded border border-[#2a2a2a]">
          <div className="min-w-0">
            <p className="text-[11px] text-[#ccc] truncate">{m.description}</p>
            <p className="text-[10px] text-[#555]">{m.size_gb.toFixed(1)} GB</p>
          </div>
          <div className="shrink-0 ml-2">
            {m.installed ? (
              <span className="flex items-center gap-1 text-[10px] text-[#2bc253]">
                <CheckCircle size={11} /> 설치됨
              </span>
            ) : downloading === m.key ? (
              <span className="flex items-center gap-1 text-[10px] text-[#f5a623]">
                <Loader2 size={11} className="animate-spin" /> 다운로드 중…
              </span>
            ) : (
              <button
                onClick={() => downloadModel(m.key)}
                className="flex items-center gap-1 px-2 py-0.5 bg-[#0078d4] hover:bg-[#006abc] rounded text-white text-[10px] transition-colors"
              >
                <Download size={10} /> 다운로드
              </button>
            )}
          </div>
        </div>
      ))}
      <p className="text-[#444] text-[10px] flex items-center gap-1">
        <AlertCircle size={10} />
        Whisper, Silero VAD는 첫 사용 시 자동 다운로드됩니다
      </p>
    </div>
  )
}
