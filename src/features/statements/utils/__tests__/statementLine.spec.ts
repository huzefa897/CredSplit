import { describe, expect, it } from 'vitest'

import { suggestFromLine } from '@/features/statements/utils/statementLine'

describe('suggestFromLine', () => {
  it('reads the date, description, amount and balance of a row', () => {
    expect(
      suggestFromLine('04/12/2025 02/12/2025 9001 ACME GROCER 0001 TESTVILLE 45.90 1,045.90'),
    ).toEqual({
      date: '2025-12-04',
      description: 'ACME GROCER 0001 TESTVILLE',
      amountCents: 4590,
      balanceCents: 104590,
    })
  })

  it('reads a credit as negative', () => {
    expect(
      suggestFromLine('08/12/2025 08/12/2025 9000 PAYMENT - THANK YOU 500.00 CR 545.90'),
    ).toMatchObject({ amountCents: -50000, balanceCents: 54590 })
  })

  it('leaves out what it cannot find', () => {
    expect(suggestFromLine('something else')).toEqual({
      date: '',
      description: '',
      amountCents: null,
      balanceCents: null,
    })
  })

  it('does not take part of a longer number for an amount', () => {
    expect(suggestFromLine('04/12/2025 04/12/2025 9001 SHOP 123456.78 9.99')).toMatchObject({
      amountCents: 12345678,
      balanceCents: 999,
    })
  })
})
