// FILE: apps/panel/src/features/transcribe/split-subs-route.ts
// Calls the split_subs route via the API client.
// Separated so it's easy to mock in tests.

import * as api from '../../lib/api-client'
import type { Segment, Subtitle } from '../../shared/types'

export default async function splitSubsRoute(segments: Segment[]): Promise<Subtitle[]> {
  try {
    return await api.splitSubtitles(segments)
  } catch (e) {
    // Graceful fallback: use raw segments as subtitles
    console.error('[split-subs-route]', e)
    return segments.map(s => ({ start: s.start, end: s.end, text: s.text }))
  }
}
