import { describe, expect, it } from 'vitest'

import { MAX_TOTAL_SHARES, splitCents } from '@/features/assignments/utils/split'

describe('splitCents', () => {
  it('splits the dinner example by shares', () => {
    expect(splitCents(14000, [9, 1])).toEqual([12600, 1400])
  })

  it('gives leftover cents one each to the first holders, in order', () => {
    expect(splitCents(100, [1, 1, 1])).toEqual([34, 33, 33])
    expect(splitCents(101, [1, 1, 1])).toEqual([34, 34, 33])
  })

  it('lets the sign flow through', () => {
    expect(splitCents(-100, [1, 1, 1])).toEqual([-34, -33, -33])
    expect(splitCents(0, [2, 3])).toEqual([0, 0])
  })

  it.each([[[]], [[0]], [[1.5]], [[-1]], [[MAX_TOTAL_SHARES + 1]]])(
    'refuses shares %j',
    (shares) => {
      expect(() => splitCents(100, shares)).toThrow(RangeError)
    },
  )

  it('refuses fractional money', () => {
    expect(() => splitCents(10.5, [1])).toThrow(TypeError)
  })

  it('always adds back to the amount, for 1 to 100 shares and either sign', () => {
    let seed = 7
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648)
    for (let total = 1; total <= MAX_TOTAL_SHARES; total++) {
      for (const amount of [-99999, -1, 0, 1, 7, 100, 123457, next() % 10_000_000]) {
        const first = total === 1 ? 1 : 1 + (next() % (total - 1))
        const shares = total === 1 ? [1] : [first, total - first]
        const parts = splitCents(amount, shares)
        expect(parts.reduce((a, b) => a + b, 0)).toBe(amount)
        expect(parts.every(Number.isInteger)).toBe(true)
      }
    }
  })
})
