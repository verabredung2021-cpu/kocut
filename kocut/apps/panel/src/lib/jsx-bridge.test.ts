// FILE: apps/panel/src/lib/jsx-bridge.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

describe('jsx-bridge', () => {
  let originalCSInterface: unknown

  beforeEach(() => {
    originalCSInterface = (window as any).CSInterface
    vi.resetModules()
  })

  afterEach(() => {
    (window as any).CSInterface = originalCSInterface
    delete (window as any).__adobe_cep__
  })

  describe('dev mode (no CEP)', () => {
    it('ping returns pong mock', async () => {
      const { invoke } = await import('./jsx-bridge')
      const result = await invoke<string>('ping')
      expect(result).toBe('pong')
    })

    it('getAudioOutputDir returns mock path', async () => {
      const { invoke } = await import('./jsx-bridge')
      const result = await invoke<string>('getAudioOutputDir')
      expect(result).toBe('C:/Users/mock/AppData/Roaming/KoCut/tmp')
    })

    it('getSequenceInfo returns mock sequence', async () => {
      const { invoke } = await import('./jsx-bridge')
      const result = await invoke<{ id: string; name: string }>('getSequenceInfo')
      expect(result.id).toBe('mock-seq-001')
      expect(result.name).toBeDefined()
    })

    it('unknown function returns { success: true }', async () => {
      const { invoke } = await import('./jsx-bridge')
      const result = await invoke('someUnknownFunction')
      expect(result).toMatchObject({ success: true })
    })
  })

  describe('CEP mode (with CSInterface stub)', () => {
    it('calls evalScript with correct function name', async () => {
      const mockEvalScript = vi.fn((script: string, cb: (r: string) => void) => {
        cb(JSON.stringify({ result: 'ok' }))
      })
      ;(window as any).CSInterface = class {
        evalScript = mockEvalScript
      }
      ;(window as any).__adobe_cep__ = {}

      vi.resetModules()
      const { invoke } = await import('./jsx-bridge')
      await invoke('myFunction', 'arg1', 42)

      expect(mockEvalScript).toHaveBeenCalledWith(
        expect.stringContaining('myFunction'),
        expect.any(Function)
      )
    })

    it('rejects on EvalScript Error', async () => {
      ;(window as any).CSInterface = class {
        evalScript(_: string, cb: (r: string) => void) { cb('EvalScript Error.') }
      }
      ;(window as any).__adobe_cep__ = {}

      vi.resetModules()
      const { invoke } = await import('./jsx-bridge')
      await expect(invoke('badFunction')).rejects.toThrow('ExtendScript failed in badFunction')
    })

    it('rejects when result contains error field', async () => {
      ;(window as any).CSInterface = class {
        evalScript(_: string, cb: (r: string) => void) {
          cb(JSON.stringify({ error: 'Sequence not found' }))
        }
      }
      ;(window as any).__adobe_cep__ = {}

      vi.resetModules()
      const { invoke } = await import('./jsx-bridge')
      await expect(invoke('getSequenceInfo')).rejects.toThrow('Sequence not found')
    })
  })
})
