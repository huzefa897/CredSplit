import { describe, expect, it } from 'vitest'

import { timeZoneOptions } from '@/features/groups/utils/timeZones'

describe('timeZoneOptions', () => {
  it('lists the zones, and keeps the current one even if the browser does not know it', () => {
    expect(timeZoneOptions('Australia/Sydney')).toContain('Australia/Sydney')
    expect(timeZoneOptions('Mars/Olympus')[0]).toBe('Mars/Olympus')
  })
})
