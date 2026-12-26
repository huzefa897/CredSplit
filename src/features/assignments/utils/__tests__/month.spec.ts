import { describe, expect, it } from 'vitest'

import { formatMonth } from '@/features/assignments/utils/month'

describe('formatMonth', () => {
  it('spells out the month and year', () => {
    expect(formatMonth('2025-12')).toBe('December 2025')
    expect(formatMonth('2026-01')).toBe('January 2026')
  })
  it('leaves anything else as it was', () => {
    expect(formatMonth('soon')).toBe('soon')
  })
})
