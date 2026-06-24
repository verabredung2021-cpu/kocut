// FILE: apps/panel/src/features/image/ImagePanel.tsx
import { useCallback, useEffect, useRef, useState } from 'react'
import { ImageIcon, Loader2, Search, Upload, Download, Eraser, ZoomIn, Expand, Grid } from 'lucide-react'
import { invoke } from '../../lib/jsx-bridge'
import * as api from '../../lib/api-client'
import type { StockAsset, SequenceInfo } from '../../shared/types'

interface Props {
  sequence: SequenceInfo | null
}

type ImageTab = 'rembg' | 'upscale' | 'inpaint' | 'outpaint' | 'stock'

const TABS: { id: ImageTab; icon: typeof ImageIcon; label: string }[] = [
  { id: 'rembg',   icon: Eraser,    label: '누끼' },
  { id: 'upscale', icon: ZoomIn,    label: '업스케일' },
  { id: 'inpaint', icon: ImageIcon, label: '수정' },
  { id: 'outpaint',icon: Expand,    label: '확장' },
  { id: 'stock',   icon: Grid,      label: '에셋' },
]

export default function ImagePanel({ sequence }: Props) {
  const [tab, setTab] = useState<ImageTab>('rembg')

  return (
    <div className="flex flex-col h-full">
      {/* Sub-tab bar */}
      <div className="flex border-b border-[#333] shrink-0">
        {TABS.map(({ id, icon: Icon, label }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex-1 flex flex-col items-center gap-0.5 py-1.5 text-[10px] transition-colors ${
              tab === id ? 'text-[#0078d4] border-b-2 border-[#0078d4] -mb-px' : 'text-[#555] hover:text-[#aaa]'
            }`}
          >
            <Icon size={12} strokeWidth={1.5} />
            {label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-hidden">
        {tab === 'rembg'    && <RembgTab    sequence={sequence} />}
        {tab === 'upscale'  && <UpscaleTab  sequence={sequence} />}
        {tab === 'inpaint'  && <InpaintTab  sequence={sequence} />}
        {tab === 'outpaint' && <OutpaintTab sequence={sequence} />}
        {tab === 'stock'    && <StockTab    sequence={sequence} />}
      </div>
    </div>
  )
}

// ── Rembg ──────────────────────────────────────────────────────────────────────

function RembgTab({ sequence }: Props) {
  const [loading, setLoading] = useState(false)
  const [result, setResult]   = useState<string>('')
  const [error, setError]     = useState('')

  async function run() {
    setLoading(true); setError(''); setResult('')
    try {
      const clip = await invoke<{ path: string }>('getSelectedClipMediaPath')
      const res  = await api.removeBackground(clip.path)
      setResult(res.output_path)
      await invoke('replaceSelectedClipWithFile', res.output_path)
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  return (
    <SimpleImageAction
      label="누끼 제거"
      description="선택한 클립의 배경을 자동 제거합니다"
      icon={<Eraser size={32} strokeWidth={1} />}
      onRun={run} loading={loading} result={result} error={error}
    />
  )
}

// ── Upscale ────────────────────────────────────────────────────────────────────

function UpscaleTab({ sequence }: Props) {
  const [scale, setScale]     = useState<2 | 4>(2)
  const [loading, setLoading] = useState(false)
  const [result, setResult]   = useState<string>('')
  const [error, setError]     = useState('')

  async function run() {
    setLoading(true); setError(''); setResult('')
    try {
      const clip = await invoke<{ path: string }>('getSelectedClipMediaPath')
      const res  = await api.upscaleImage(clip.path, scale)
      setResult(res.output_path)
      await invoke('replaceSelectedClipWithFile', res.output_path)
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  return (
    <div className="flex flex-col h-full px-3 py-3 gap-3">
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-[#666]">배율</span>
        {([2, 4] as const).map(s => (
          <button key={s} onClick={() => setScale(s)}
            className={`px-3 py-1 rounded text-[11px] transition-colors ${
              scale === s ? 'bg-[#0078d4] text-white' : 'bg-[#2e2e2e] text-[#999] hover:text-[#ccc]'
            }`}>
            ×{s}
          </button>
        ))}
      </div>
      <SimpleImageAction
        label={`×${scale} 업스케일`}
        description={`Real-ESRGAN x${scale}로 화질을 향상시킵니다`}
        icon={<ZoomIn size={32} strokeWidth={1} />}
        onRun={run} loading={loading} result={result} error={error}
      />
    </div>
  )
}

// ── Inpaint ────────────────────────────────────────────────────────────────────

function InpaintTab({ sequence }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [drawing, setDrawing] = useState(false)
  const [brushSize, setBrushSize] = useState(20)
  const [loading, setLoading] = useState(false)
  const [result, setResult]   = useState<string>('')
  const [error, setError]     = useState('')
  const [imgSrc, setImgSrc]   = useState<string>('')
  const lastPos = useRef<{ x: number; y: number } | null>(null)

  async function loadClipImage() {
    try {
      const clip = await invoke<{ path: string }>('getSelectedClipMediaPath')
      setImgSrc(`file://${clip.path}`)
      const canvas = canvasRef.current!
      const ctx = canvas.getContext('2d')!
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    } catch (e: any) { setError(e.message) }
  }

  function paint(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!drawing) return
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width)  * canvas.width
    const y = ((e.clientY - rect.top)  / rect.height) * canvas.height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    if (lastPos.current) {
      ctx.lineWidth = brushSize
      ctx.strokeStyle = '#ffffff'
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(lastPos.current.x, lastPos.current.y)
      ctx.lineTo(x, y)
      ctx.stroke()
    }
    ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2)
    ctx.fill()
    lastPos.current = { x, y }
  }

  async function run() {
    const canvas = canvasRef.current!
    const maskB64 = canvas.toDataURL('image/png').split(',')[1]
    setLoading(true); setError(''); setResult('')
    try {
      const clip = await invoke<{ path: string }>('getSelectedClipMediaPath')
      const res  = await api.inpaintImage(clip.path, maskB64)
      setResult(res.output_path)
      await invoke('replaceSelectedClipWithFile', res.output_path)
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  return (
    <div className="flex flex-col h-full px-3 py-2 gap-2">
      {error && <div className="text-[#e84040] text-[11px]">{error}</div>}
      <button onClick={loadClipImage}
        className="text-[11px] text-[#0078d4] hover:underline self-start">
        선택 클립 불러오기
      </button>
      {/* Image + mask canvas */}
      <div className="relative flex-1 min-h-0 bg-[#111] rounded overflow-hidden cursor-crosshair">
        {imgSrc && <img src={imgSrc} alt="" className="absolute inset-0 w-full h-full object-contain" />}
        <canvas
          ref={canvasRef} width={512} height={288}
          className="absolute inset-0 w-full h-full opacity-60"
          onMouseDown={e => { setDrawing(true); paint(e) }}
          onMouseMove={paint}
          onMouseUp={() => { setDrawing(false); lastPos.current = null }}
          onMouseLeave={() => { setDrawing(false); lastPos.current = null }}
        />
        {!imgSrc && (
          <div className="absolute inset-0 flex items-center justify-center text-[#444] text-[11px]">
            클립을 불러온 후 마스크를 그리세요
          </div>
        )}
      </div>
      {/* Brush size + clear + run */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[#666] text-[11px] w-14 shrink-0">브러시</span>
        <input type="range" min={5} max={80} value={brushSize} onChange={e => setBrushSize(Number(e.target.value))}
          className="flex-1 accent-[#0078d4] h-1" />
        <button onClick={() => { const ctx = canvasRef.current?.getContext('2d'); ctx?.clearRect(0, 0, 512, 288) }}
          className="text-[11px] text-[#666] hover:text-[#ccc]">초기화</button>
        <button onClick={run} disabled={loading}
          className="flex items-center gap-1 px-3 py-1 bg-[#0078d4] hover:bg-[#006abc] disabled:opacity-40 rounded text-white text-[11px] transition-colors">
          {loading ? <Loader2 size={11} className="animate-spin" /> : null} 수정
        </button>
      </div>
      {result && <p className="text-[#2bc253] text-[11px]">✓ 완료: {result.split('/').pop()}</p>}
    </div>
  )
}

// ── Outpaint ───────────────────────────────────────────────────────────────────

function OutpaintTab({ sequence }: Props) {
  const [ratio, setRatio]     = useState<'16:9' | '9:16' | '1:1'>('16:9')
  const [prompt, setPrompt]   = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult]   = useState<string>('')
  const [error, setError]     = useState('')

  async function run() {
    setLoading(true); setError(''); setResult('')
    try {
      const clip = await invoke<{ path: string }>('getSelectedClipMediaPath')
      const res  = await api.outpaintImage({ image_path: clip.path, aspect_ratio: ratio, prompt })
      setResult(res.output_path)
      await invoke('replaceSelectedClipWithFile', res.output_path)
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  return (
    <div className="flex flex-col h-full px-3 py-3 gap-3">
      <div className="flex gap-1.5">
        {(['16:9', '9:16', '1:1'] as const).map(r => (
          <button key={r} onClick={() => setRatio(r)}
            className={`px-2 py-1 rounded text-[11px] transition-colors ${
              ratio === r ? 'bg-[#0078d4] text-white' : 'bg-[#2e2e2e] text-[#999]'
            }`}>{r}</button>
        ))}
      </div>
      <input
        type="text" value={prompt} onChange={e => setPrompt(e.target.value)}
        placeholder="배경 묘사 프롬프트 (선택)"
        className="bg-[#2e2e2e] border border-[#444] rounded px-2 py-1.5 text-[11px] text-[#ccc] placeholder-[#555]"
      />
      {error && <div className="text-[#e84040] text-[11px]">{error}</div>}
      {result && <p className="text-[#2bc253] text-[11px]">✓ {result.split('/').pop()}</p>}
      <button onClick={run} disabled={loading}
        className="flex items-center justify-center gap-1.5 py-2 bg-[#0078d4] hover:bg-[#006abc] disabled:opacity-40 rounded text-white text-[11px] font-medium transition-colors mt-auto">
        {loading ? <Loader2 size={11} className="animate-spin" /> : <Expand size={11} />}
        {ratio} 확장
      </button>
    </div>
  )
}

// ── Stock ──────────────────────────────────────────────────────────────────────

function StockTab({ sequence }: Props) {
  const [query,    setQuery]    = useState('')
  const [results,  setResults]  = useState<StockAsset[]>([])
  const [loading,  setLoading]  = useState(false)
  const [page,     setPage]     = useState(1)
  const [error,    setError]    = useState('')
  const [downloading, setDownloading] = useState<string | null>(null)

  async function search(p = 1) {
    if (!query.trim()) return
    setLoading(true); setError('')
    try {
      const res = await api.searchStock(query, 'all', p, 20)
      setResults(p === 1 ? res.results : prev => [...prev, ...res.results])
      setPage(p)
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  async function insertAsset(asset: StockAsset) {
    setDownloading(asset.id)
    try {
      // Download to temp
      const tempPath = `~/.cutback/stock/${asset.id.replace(/[^a-z0-9]/gi, '_')}.${asset.source === 'giphy' ? 'gif' : 'mp4'}`
      // In real impl: electron's download API. Here we pass URL to ExtendScript download helper.
      await invoke('insertFileAtPlayhead', asset.download_url)
    } catch (e: any) { setError(e.message) }
    finally { setDownloading(null) }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Search bar */}
      <div className="flex gap-1.5 px-3 py-2 border-b border-[#333] shrink-0">
        <input
          value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && search(1)}
          placeholder="검색어 입력…"
          className="flex-1 bg-[#2e2e2e] border border-[#444] rounded px-2 py-1 text-[11px] text-[#ccc] placeholder-[#555]"
        />
        <button onClick={() => search(1)} disabled={loading}
          className="p-1.5 bg-[#0078d4] hover:bg-[#006abc] rounded text-white transition-colors">
          {loading ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
        </button>
      </div>
      {error && <div className="px-3 pt-1 text-[#e84040] text-[11px]">{error}</div>}
      {/* Grid */}
      <div className="flex-1 overflow-y-auto p-2 grid grid-cols-2 gap-1.5 content-start">
        {results.map(asset => (
          <div key={asset.id} className="relative group rounded overflow-hidden bg-[#1f1f1f] cursor-pointer"
            onClick={() => insertAsset(asset)}
            title={asset.title}
          >
            <img src={asset.thumbnail_url} alt={asset.title}
              className="w-full aspect-video object-cover" loading="lazy" />
            {/* Source badge */}
            <span className="absolute top-1 left-1 text-[9px] px-1 rounded bg-black/60 text-[#aaa]">
              {asset.source === 'giphy' ? 'GIF' : asset.source === 'pexels_video' ? 'VIDEO' : 'PHOTO'}
            </span>
            {/* Hover overlay */}
            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              {downloading === asset.id
                ? <Loader2 size={18} className="animate-spin text-white" />
                : <Download size={18} className="text-white" />
              }
            </div>
          </div>
        ))}
      </div>
      {/* Load more */}
      {results.length > 0 && (
        <div className="px-3 py-1.5 shrink-0">
          <button onClick={() => search(page + 1)} disabled={loading}
            className="w-full text-[#0078d4] text-[11px] hover:underline">
            더 불러오기
          </button>
        </div>
      )}
    </div>
  )
}

// ── Shared simple action card ──────────────────────────────────────────────────

function SimpleImageAction({
  label, description, icon, onRun, loading, result, error
}: {
  label: string; description: string; icon: React.ReactNode
  onRun: () => void; loading: boolean; result: string; error: string
}) {
  return (
    <div className="flex flex-col h-full px-3 py-3 gap-3 items-center justify-center text-center">
      <div className="text-[#3a3a3a]">{icon}</div>
      <p className="text-[#555] text-[11px]">{description}</p>
      {error && <p className="text-[#e84040] text-[11px]">{error}</p>}
      {result && <p className="text-[#2bc253] text-[11px]">✓ {result.split('/').pop()}</p>}
      <button onClick={onRun} disabled={loading}
        className="flex items-center gap-1.5 px-4 py-2 bg-[#0078d4] hover:bg-[#006abc] disabled:opacity-40 rounded text-white text-[11px] font-medium transition-colors">
        {loading ? <Loader2 size={12} className="animate-spin" /> : null}
        {loading ? '처리 중…' : label}
      </button>
    </div>
  )
}
