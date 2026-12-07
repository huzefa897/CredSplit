import { describe, expect, it } from 'vitest'

import { BANKS, bankById } from '@/shared/utils/banks'

describe('banks', () => {
  it('offers ANZ now and lists the others as coming soon', () => {
    const available = BANKS.filter((b) => b.available).map((b) => b.id)
    expect(available).toEqual(['anz'])
    expect(BANKS.length).toBeGreaterThan(2)
    expect(BANKS.filter((b) => !b.available).every((b) => b.name.length > 0)).toBe(true)
  })

  it('finds a bank by id, only when it can be used', () => {
    expect(bankById('anz')?.name).toBe('ANZ')
    expect(bankById('westpac')).toBeNull()
    expect(bankById('nope')).toBeNull()
    expect(bankById(undefined)).toBeNull()
  })
})
