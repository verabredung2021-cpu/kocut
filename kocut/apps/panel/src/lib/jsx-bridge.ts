// FILE: apps/panel/src/lib/jsx-bridge.ts
// KoCut CEP evalScript bridge.

declare global {
  interface Window {
    __adobe_cep__?: any
    CSInterface?: any
  }
}

let csiInstance: any = null

function getCSI(): any {
  if (csiInstance) return csiInstance
  try {
    if (window.CSInterface) csiInstance = new window.CSInterface()
  } catch {
    csiInstance = null
  }
  return csiInstance
}

function hasRawCEP(): boolean {
  return !!window.__adobe_cep__ && typeof window.__adobe_cep__.evalScript === 'function'
}

function encodeArg(arg: unknown): string {
  return JSON.stringify(arg)
}

function safeParse<T>(raw: string): T {
  try { return JSON.parse(raw) as T } catch { return raw as unknown as T }
}

function formatEvalError(fnName: string, script: string, raw: string): Error {
  return new Error(`ExtendScript failed in ${fnName}. Raw=${raw}. Script=${script}. This usually means the CEP ScriptPath did not load or the host JSX has a syntax/runtime error. Restart Premiere after running node scripts/dev-setup.js.`)
}

export async function invoke<T = unknown>(fnName: string, ...args: unknown[]): Promise<T> {
  const script = `${fnName}(${args.map(encodeArg).join(', ')})`
  const csi = getCSI()
  if (!csi && !hasRawCEP()) {
    console.warn(`[jsx-bridge] CEP not available, mocking ${fnName}`, args)
    return mockResponse(fnName) as T
  }

  return new Promise<T>((resolve, reject) => {
    const cb = (raw: string) => {
      try {
        if (raw === 'EvalScript Error.' || raw === 'EvalScript error.' || raw === null || raw === undefined) {
          reject(formatEvalError(fnName, script, String(raw)))
          return
        }
        const parsed = safeParse<any>(raw)
        if (parsed && typeof parsed === 'object' && parsed.error) {
          reject(new Error(`${parsed.error}${parsed.line ? ` at JSX line ${parsed.line}` : ''}${parsed.debug ? ` | debug=${JSON.stringify(parsed.debug)}` : ''}`))
          return
        }
        resolve(parsed as T)
      } catch (e) { reject(e) }
    }
    try {
      if (csi && typeof csi.evalScript === 'function') csi.evalScript(script, cb)
      else window.__adobe_cep__.evalScript(script, cb)
    } catch (err) { reject(err) }
  })
}

export function openURL(url: string): void {
  const csi = getCSI()
  if (csi && typeof csi.openURLInDefaultBrowser === 'function') csi.openURLInDefaultBrowser(url)
  else if (window.__adobe_cep__?.openURLInDefaultBrowser) window.__adobe_cep__.openURLInDefaultBrowser(url)
  else window.open(url, '_blank')
}

function mockResponse(fnName: string): unknown {
  const seq = { id: 'mock-seq-001', sequenceID: 'mock-seq-001', name: 'Mock Sequence', duration: 300, frameRate: 29.97, width: 1920, height: 1080, videoTracks: 1, audioTracks: 1, source: 'mock' }
  const mocks: Record<string, unknown> = {
    ping: 'pong',
    kocutPing: { ok: true, pong: true },
    getSequenceInfo: seq,
    listProjectSequences: { sequences: [seq], debug: { mock: true } },
    setWorkingSequence: seq,
    setKocutSequence: seq,
    getActiveSequenceDebug: { ok: true, info: seq, sequences: [seq], debug: { mock: true } },
    getAudioOutputDir: 'C:/Users/mock/AppData/Roaming/KoCut/tmp',
    renderSequenceAudio: { jobID: 'mock-job-001', jobId: 'mock-job-001', outPath: 'C:/tmp/mock.wav', status: 'queued' },
    pollAudioJob: { jobID: 'mock-job-001', jobId: 'mock-job-001', status: 'done', progress: 100, outPath: 'C:/tmp/mock.wav' },
    rippleDeleteRange: { success: true },
    rippleDeleteRanges: { success: true, applied: 0, errors: [] },
    setPlayheadPosition: { success: true },
    previewMarkerRange: { success: true },
  }
  return mocks[fnName] ?? { success: true }
}