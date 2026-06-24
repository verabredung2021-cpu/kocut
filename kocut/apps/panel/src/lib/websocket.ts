// FILE: apps/panel/src/lib/websocket.ts
// Reactive WebSocket client for streaming job progress.

const WS_BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:7860')
  .replace(/^http/, 'ws')

export type WSMessage =
  | { type: 'segment'; index: number; total: number; segment: unknown }
  | { type: 'done'; total: number }
  | { type: 'pong' }
  | { type: 'progress'; value: number; message?: string }
  | { type: 'error'; message: string }

type Listener = (msg: WSMessage) => void

const _connections = new Map<string, WebSocket>()
const _listeners = new Map<string, Set<Listener>>()

export function subscribeJob(jobId: string, onMessage: Listener): () => void {
  // Initialise listener set
  if (!_listeners.has(jobId)) _listeners.set(jobId, new Set())
  _listeners.get(jobId)!.add(onMessage)

  // Open WS if not already open
  if (!_connections.has(jobId)) {
    const ws = new WebSocket(`${WS_BASE}/ws/jobs/${jobId}`)

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as WSMessage
        _listeners.get(jobId)?.forEach((l) => l(msg))
      } catch {/* ignore malformed */ }
    }

    ws.onclose = () => {
      _connections.delete(jobId)
    }

    ws.onerror = () => {
      _listeners.get(jobId)?.forEach((l) =>
        l({ type: 'error', message: 'WebSocket connection failed' })
      )
    }

    // Keep-alive ping every 15s
    const pingInterval = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.send('ping')
      else clearInterval(pingInterval)
    }, 15000)

    _connections.set(jobId, ws)
  }

  // Unsubscribe function
  return () => {
    _listeners.get(jobId)?.delete(onMessage)
    if (_listeners.get(jobId)?.size === 0) {
      _connections.get(jobId)?.close()
      _connections.delete(jobId)
      _listeners.delete(jobId)
    }
  }
}

export function closeJob(jobId: string): void {
  _connections.get(jobId)?.close()
  _connections.delete(jobId)
  _listeners.delete(jobId)
}
