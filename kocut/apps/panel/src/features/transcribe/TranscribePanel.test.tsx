// FILE: apps/panel/src/features/transcribe/TranscribePanel.test.tsx
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import TranscribePanel from './TranscribePanel'
import * as bridge from '../../lib/jsx-bridge'
import * as api from '../../lib/api-client'

const MOCK_SEQUENCE = {
  id: 'seq-001',
  sequenceID: 'seq-001',
  name: 'Test Sequence',
  duration: 300,
  frameRate: 29.97,
  width: 1920,
  height: 1080,
}

const MOCK_MANIFEST = {
  sequenceName: 'Test Sequence',
  sequenceID: 'seq-001',
  frameRate: 29.97,
  clips: [
    { name: 'A001.mov', start: 0.0, end: 6.0, inPoint: 0.0, outPoint: 6.0, mediaPath: 'A001.mov', trackIndex: 1 },
  ],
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
    vi.spyOn(bridge, 'invoke').mockImplementation(async (fn: string, ..._args: unknown[]) => {
      if (fn === 'getActiveSequenceAudioManifest') return MOCK_MANIFEST
      if (fn === 'rippleDeleteRange') return { success: true }
      if (fn === 'setPlayheadPosition') return { success: true }
      if (fn === 'createCaptionTrack') return { success: true, count: 1 }
      return { success: true }
    })

    // Default api mocks
    vi.spyOn(api, 'transcribeSequence').mockResolvedValue({
      job_id: 'tx-001',
      segments: MOCK_SEGMENTS,
      language: 'ko',
      duration: 6.0,
    } as any)
    vi.spyOn(api, 'splitSubtitles').mockResolvedValue([
      { start: 0.0, end: 3.0, text: '안녕하세요' },
      { start: 3.0, end: 6.0, text: '어 그러니까' },
    ] as any)
  })

  it('renders idle state with the transcript button', () => {
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    expect(screen.getByText(/Make transcript/i)).toBeInTheDocument()
    expect(screen.getByText(/reads the active Premiere sequence directly/i)).toBeInTheDocument()
  })

  it('disables button when sequence is null', () => {
    render(<TranscribePanel sequence={null} />)
    const btn = screen.getByText(/Make transcript/i)
    expect(btn.closest('button')).toBeDisabled()
  })

  it('shows model selector', () => {
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    expect(screen.getByText(/Large v3/i)).toBeInTheDocument()
    expect(screen.getByText(/Turbo/i)).toBeInTheDocument()
  })

  it('starts transcription and shows words', async () => {
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    fireEvent.click(screen.getByText(/Make transcript/i))

    await waitFor(() => {
      expect(screen.getByText('안녕하세요')).toBeInTheDocument()
    }, { timeout: 3000 })
    expect(screen.getByText('그러니까')).toBeInTheDocument()
    expect(bridge.invoke).toHaveBeenCalledWith('getActiveSequenceAudioManifest', 'seq-001')
    expect(api.transcribeSequence).toHaveBeenCalled()
  })

  it('calls rippleDeleteRange on Delete key', async () => {
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    fireEvent.click(screen.getByText(/Make transcript/i))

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
    fireEvent.click(screen.getByText(/Make transcript/i))

    await waitFor(() => screen.getByText(/Create captions/i))
    expect(screen.getByText(/Create captions/i)).toBeInTheDocument()
  })

  it('creates caption tracks when Create captions is clicked', async () => {
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    fireEvent.click(screen.getByText(/Make transcript/i))

    const btn = await waitFor(() => screen.getByText(/Create captions/i))
    fireEvent.click(btn)

    await waitFor(() => {
      expect(bridge.invoke).toHaveBeenCalledWith('createCaptionTrack', expect.any(String), 'ko', 2)
    })
  })

  it('shows error message on API failure', async () => {
    vi.spyOn(api, 'transcribeSequence').mockRejectedValue(new Error('API timeout'))
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    fireEvent.click(screen.getByText(/Make transcript/i))

    await waitFor(() => screen.getByText(/API timeout/i))
  })

  it('shows an error when the sequence has no audio clips', async () => {
    vi.spyOn(bridge, 'invoke').mockResolvedValue({ sequenceName: 'Empty', clips: [] } as any)
    render(<TranscribePanel sequence={MOCK_SEQUENCE} />)
    fireEvent.click(screen.getByText(/Make transcript/i))

    await waitFor(() => screen.getByText(/no readable audio clips/i))
  })
})
