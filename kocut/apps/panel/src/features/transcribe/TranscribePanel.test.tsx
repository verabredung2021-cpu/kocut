// FILE: apps/panel/src/features/transcribe/TranscribePanel.test.tsx
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import TranscribePanel from './TranscribePanel'
import * as bridge from '../../lib/jsx-bridge'
import * as api from '../../lib/api-client'

const MOCK_SEQUENCE = {
  id: 'seq-001',
  name: 'Test Sequence',
  duration: 300,
  frameRate: 29.97,
  width: 1920,
  height: 1080,
}

const MOCK_SEGMENTS = [
  {
    start: 0.0, end: 3.0, text: '안녕하세요',
    words: [
      { start: 0.0, end: 1.5, word: '안녕하세요', prob: 0.95 }
    ]
  },
  {
    start: 3.0, end: 6.0, text: '어 그러니까',
    words: [
      { start: 3.0, end: 3.4, word: '어', prob: 0.45 },
      { start: 3.5, end: 3.9, word: '그러니까', prob: 0.88 },
    ]
  }
]

describe('TranscribePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    // Default bridge mocks
    vi.spyOn(bridge, 'invoke').mockImplementation(async (fn: string, ...args: unknown[]) => {
      if (fn === 'getAudioOutputDir') return '/tmp/cutback/audio'
      if (fn === 'renderSequenceAudio') return { jobID: 'job-001', outPath: '/tmp/test.wav' }
      if (fn === 'pollAudioJob') return { status: 'done', progress: 100 }
      if (fn === 'rippleDeleteRange') return { success: true }
      if (fn === 'setPlayheadPosition') return { success: true }
      if (fn === 'createCaptionTrack') return { success: true, count: 1 }
      return { success: true }
    })

    // Default api mocks
    vi.spyOn(api, 'transcribe').mockResolvedValue({
      job_id: 'tx-001',
      segments: MOCK_SEGMENTS,
      language: 'ko',
      duration: 6.0,
    })
    vi.spyOn(api, 'splitSubtitles').mockResolvedValue([
      { start: 0.0, end: 3.0, text: '안녕하세요' },
      { start: 3.0, end: 6.0, text: '어 그러니까' },
    ])
  })

  it('renders idle state with sequence name', () => {
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    expect(screen.getByText(/트랜스크립트 만들기/i)).toBeInTheDocument()
  })

  it('disables button when sequence is null', () => {
    render(<TranscribePanel sequence={null} />)
    const btn = screen.getByText(/트랜스크립트 만들기/i)
    expect(btn.closest('button')).toBeDisabled()
  })

  it('shows model selector', () => {
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    expect(screen.getByText(/Large v3/i)).toBeInTheDocument()
    expect(screen.getByText(/Turbo/i)).toBeInTheDocument()
  })

  it('starts transcription and shows words', async () => {
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    fireEvent.click(screen.getByText(/트랜스크립트 만들기/i))

    await waitFor(() => {
      expect(screen.getByText('안녕하세요')).toBeInTheDocument()
    }, { timeout: 3000 })
  })

  it('shows low-confidence words in warning color', async () => {
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    fireEvent.click(screen.getByText(/트랜스크립트 만들기/i))

    await waitFor(() => screen.getByText('어'))
    // "어" has prob 0.45 — should have orange class
    const wordEl = screen.getByText('어')
    expect(wordEl.className).toContain('f5a623')
  })

  it('calls rippleDeleteRange on Delete key', async () => {
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    fireEvent.click(screen.getByText(/트랜스크립트 만들기/i))

    await waitFor(() => screen.getByText('안녕하세요'))

    // Select first word
    fireEvent.mouseDown(screen.getByText('안녕하세요'))
    fireEvent.mouseUp(document)
    fireEvent.keyDown(window, { key: 'Delete' })

    await waitFor(() => {
      expect(bridge.invoke).toHaveBeenCalledWith('rippleDeleteRange', expect.any(Number), expect.any(Number))
    })
  })

  it('shows subtitle generation button after transcription', async () => {
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    fireEvent.click(screen.getByText(/트랜스크립트 만들기/i))

    await waitFor(() => screen.getByText(/자막 트랙 생성/i))
    expect(screen.getByText(/자막 트랙 생성/i)).toBeInTheDocument()
  })

  it('shows error message on API failure', async () => {
    vi.spyOn(api, 'transcribe').mockRejectedValue(new Error('API timeout'))
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    fireEvent.click(screen.getByText(/트랜스크립트 만들기/i))

    await waitFor(() => screen.getByText(/API timeout/i))
  })
})
