import { describe, expect, it } from 'vitest'

import { formatDate, formatDateTime } from '@/utils/dates'

describe('formatDate', () => {
  it('shows the statement’s own date whatever the time zone', () => {
    expect(formatDate('2025-12-04')).toBe('4 Dec 2025')
    expect(formatDate('2026-01-03')).toBe('3 Jan 2026')
  })

  it('returns what it cannot read unchanged', () => {
    expect(formatDate('soon')).toBe('soon')
  })
})

describe('formatDateTime', () => {
  it('shows a moment and leaves nonsense alone', () => {
    expect(formatDateTime('2026-12-06T10:30:00Z')).toContain('2026')
    expect(formatDateTime('never')).toBe('never')
  })
})
