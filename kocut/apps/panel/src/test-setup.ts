import { vi } from 'vitest'
// FILE: apps/panel/src/test-setup.ts
import '@testing-library/jest-dom'

// Stub CEP globals that don't exist in jsdom
;(window as any).__adobe_cep__ = undefined
;(window as any).CSInterface = undefined
;(window as any).__CUTBACK_API_URL__ = 'http://localhost:7860'

// Stub fetch for tests that don't explicitly mock it
global.fetch = vi.fn().mockResolvedValue({
  ok: true,
  json: async () => ({}),
  text: async () => '',
})

// Silence wavesurfer errors in jsdom
vi.mock('wavesurfer.js', () => ({
  default: {
    create: vi.fn(() => ({
      load: vi.fn().mockResolvedValue(undefined),
      getDuration: vi.fn().mockReturnValue(0),
      destroy: vi.fn(),
    })),
  },
}))
