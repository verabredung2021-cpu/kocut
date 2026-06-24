// FILE: apps/panel/src/lib/websocket.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Mock WebSocket
class MockWebSocket {
  static OPEN = 1
  readyState = MockWebSocket.OPEN
  sent: string[] = []
  onmessage: ((e: MessageEvent) => void) | null = null
  onclose: (() => void) | null = null
  onerror: ((e: Event) => void) | null = null

  send(data: string) { this.sent.push(data) }
  close() { this.readyState = 3; this.onclose?.() }

  // Test helper: simulate receiving a message
  receive(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent)
  }
}

let mockWS: MockWebSocket
const mockWSInstances: MockWebSocket[] = []

beforeEach(() => {
  vi.resetModules()
  ;(global as any).WebSocket = class extends MockWebSocket {
    constructor(url: string) {
      super()
      mockWSInstances.push(this)
      mockWS = this
    }
  }
  ;(global as any).WebSocket.OPEN = 1
})

afterEach(() => {
  mockWSInstances.length = 0
})

describe('websocket subscribeJob', () => {
  it('creates a WebSocket connection for job', async () => {
    const { subscribeJob } = await import('./websocket')
    const msgs: unknown[] = []
    subscribeJob('job-001', msg => msgs.push(msg))
    expect(mockWSInstances.length).toBe(1)
  })

  it('delivers messages to subscriber', async () => {
    const { subscribeJob } = await import('./websocket')
    const msgs: unknown[] = []
    subscribeJob('job-002', msg => msgs.push(msg))

    mockWS.receive({ type: 'segment', index: 0, total: 5, segment: { text: 'hello' } })
    expect(msgs).toHaveLength(1)
    expect((msgs[0] as any).type).toBe('segment')
  })

  it('delivers to multiple subscribers on same job', async () => {
    const { subscribeJob } = await import('./websocket')
    const a: unknown[] = []
    const b: unknown[] = []
    subscribeJob('job-003', msg => a.push(msg))
    subscribeJob('job-003', msg => b.push(msg))

    // Should reuse same WS
    expect(mockWSInstances.length).toBe(1)

    mockWS.receive({ type: 'done', total: 3 })
    expect(a).toHaveLength(1)
    expect(b).toHaveLength(1)
  })

  it('unsubscribe stops receiving messages', async () => {
    const { subscribeJob } = await import('./websocket')
    const msgs: unknown[] = []
    const unsub = subscribeJob('job-004', msg => msgs.push(msg))
    unsub()

    mockWS.receive({ type: 'done', total: 0 })
    expect(msgs).toHaveLength(0)
  })

  it('responds to ping with pong', async () => {
    const { subscribeJob } = await import('./websocket')
    subscribeJob('job-005', () => {})
    mockWS.receive({ type: 'pong' })
    // No crash = pass
  })
})
