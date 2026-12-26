import { describe, expect, it } from 'vitest'

import { describeOwners } from '@/features/assignments/utils/describe'

const names = { a: 'Alex', b: 'Bea' }
const held = (memberId: string, shares: number, amountCents = 0) => ({
  memberId,
  shares,
  amountCents,
})

describe('describeOwners', () => {
  it('names nothing for an unassigned row', () => {
    expect(describeOwners({ shares: [] }, names, 2)).toBe('')
  })

  it('names one person alone', () => {
    expect(describeOwners({ shares: [held('b', 1, 500)] }, names, 2)).toBe('Bea')
  })

  it('calls one share each Combined', () => {
    expect(describeOwners({ shares: [held('a', 1), held('b', 1)] }, names, 2)).toBe('Combined')
  })

  it('spells out any other split with the amounts', () => {
    expect(describeOwners({ shares: [held('a', 9, 12600), held('b', 1, 1400)] }, names, 2)).toBe(
      'Alex 9 shares ($126.00), Bea 1 share ($14.00)',
    )
  })

  it('does not call a lone member Combined, and survives an unknown member', () => {
    expect(describeOwners({ shares: [held('a', 1)] }, names, 1)).toBe('Alex')
    expect(describeOwners({ shares: [held('z', 2, 100)] }, names, 2)).toContain('Someone who left')
  })
})
