import { describe, expect, it } from 'vitest'

import { centsToInput, formatCents, parseCents } from '@/shared/utils/money'

describe('formatCents', () => {
  it.each([
    [0, '$0.00'],
    [5, '$0.05'],
    [450, '$4.50'],
    [123456, '$1,234.56'],
    [100000000, '$1,000,000.00'],
    [-500, '-$5.00'],
    [-1, '-$0.01'],
  ])('formats %i as %s', (cents, text) => {
    expect(formatCents(cents)).toBe(text)
  })
})

describe('centsToInput', () => {
  it.each([
    [0, '0.00'],
    [5, '0.05'],
    [123456, '1234.56'],
    [-50000, '-500.00'],
  ])('writes %i as %s and it parses back', (cents, text) => {
    expect(centsToInput(cents)).toBe(text)
    expect(parseCents(text)).toBe(cents)
  })
})

describe('parseCents', () => {
  it.each([
    ['12', 1200],
    ['12.5', 1250],
    ['12.50', 1250],
    ['$1,234.50', 123450],
    [' 0.07 ', 7],
    ['-5', -500],
    ['- $5.25', -525],
    ['500.00 CR', -50000],
    ['18.90', 1890],
    ['1000000', 100000000],
  ])('reads %j as %i cents', (text, cents) => {
    expect(parseCents(text)).toBe(cents)
  })

  it.each(['', 'abc', '1.234', '1,23.45', '12.', '.5', '1e3', '$', '12 34', '99999999999999999'])(
    'refuses %j',
    (text) => {
      expect(parseCents(text)).toBeNull()
    },
  )

  it('never rounds a float into place', () => {
    expect(parseCents('0.1')).toBe(10)
    expect(parseCents('19.99')).toBe(1999)
    expect(parseCents('1.005')).toBeNull()
  })

  it('round-trips with formatCents', () => {
    for (const cents of [0, 1, 99, 100, 123456, -4321]) {
      expect(parseCents(formatCents(cents))).toBe(cents)
    }
  })
})
