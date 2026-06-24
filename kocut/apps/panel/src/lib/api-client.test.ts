// FILE: apps/panel/src/lib/api-client.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockFetch = vi.fn()
global.fetch = mockFetch

function mockOk(data: unknown) {
  return { ok: true, json: async () => data, text: async () => JSON.stringify(data) }
}

function mockError(status: number, detail: string) {
  return { ok: false, status, json: async () => ({ detail }), text: async () => detail }
}

beforeEach(() => { mockFetch.mockReset() })

describe('api-client', () => {
  describe('health()', () => {
    it('returns ok status', async () => {
      mockFetch.mockResolvedValue(mockOk({ status: 'ok', version: '1.0.0' }))
      const { health } = await import('./api-client')
      const result = await health()
      expect(result.status).toBe('ok')
    })
  })

  describe('transcribe()', () => {
    it('sends correct request body', async () => {
      mockFetch.mockResolvedValue(mockOk({
        job_id: 'j1', segments: [], language: 'ko', duration: 5.0
      }))
      const { transcribe } = await import('./api-client')
      await transcribe({ wav_path: '/test.wav', model: 'large-v3' })

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/transcribe'),
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('large-v3'),
        })
      )
    })

    it('throws on non-ok response', async () => {
      mockFetch.mockResolvedValue(mockError(400, 'File not found: /bad.wav'))
      const { transcribe } = await import('./api-client')
      await expect(transcribe({ wav_path: '/bad.wav' })).rejects.toThrow('File not found')
    })
  })

  describe('detectSilence()', () => {
    it('sends vad_threshold in body', async () => {
      mockFetch.mockResolvedValue(mockOk({
        cuts: [], total_silence_s: 0, preserved_events: [], stats: {}
      }))
      const { detectSilence } = await import('./api-client')
      await detectSilence({ wav_path: '/test.wav', vad_threshold: 0.7 })

      const body = JSON.parse(mockFetch.mock.calls[0][1].body)
      expect(body.vad_threshold).toBe(0.7)
    })
  })

  describe('searchStock()', () => {
    it('encodes query in URL', async () => {
      mockFetch.mockResolvedValue(mockOk({ results: [], total: 0, page: 1, per_page: 20 }))
      const { searchStock } = await import('./api-client')
      await searchStock('한국 도시')

      const url = mockFetch.mock.calls[0][0]
      expect(url).toContain(encodeURIComponent('한국 도시'))
    })
  })

  describe('removeBackground()', () => {
    it('sends image_path and returns output_path', async () => {
      mockFetch.mockResolvedValue(mockOk({ job_id: 'j2', output_path: '/out/rembg.png' }))
      const { removeBackground } = await import('./api-client')
      const result = await removeBackground('/input/photo.jpg')
      expect(result.output_path).toBe('/out/rembg.png')
    })
  })
})
