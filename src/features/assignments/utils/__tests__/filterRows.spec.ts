import { describe, expect, it } from 'vitest'

import { filterRows, hasFilters } from '@/features/assignments/utils/filterRows'
import type { AssignedRow } from '@/features/assignments/types/assignment'
import { testAssignedRows } from '@/test/mocks/assignmentService'

const rows: AssignedRow[] = [
  {
    ...testAssignedRows[0]!,
    id: 1,
    description: 'ACME GROCER',
    date: '2025-12-04',
    amountCents: 4590,
    categoryId: 'c-1',
    status: 'assigned',
  },
  {
    ...testAssignedRows[0]!,
    id: 2,
    description: 'Fake Cafe',
    date: '2025-12-10',
    amountCents: 450,
    cardLast4: '9002',
  },
  {
    ...testAssignedRows[0]!,
    id: 3,
    description: 'REFUND ACME',
    date: '2025-12-20',
    amountCents: -2500,
    status: 'skipped',
  },
]
const ids = (f: Parameters<typeof filterRows>[1]) => filterRows(rows, f).map((r) => r.id)

describe('filterRows', () => {
  it('keeps everything with no filters', () => {
    expect(ids({})).toEqual([1, 2, 3])
    expect(hasFilters({})).toBe(false)
  })

  it('filters by status (several at once)', () => {
    expect(ids({ status: ['assigned'] })).toEqual([1])
    expect(ids({ status: ['assigned', 'skipped'] })).toEqual([1, 3])
    expect(hasFilters({ status: [] })).toBe(false)
    expect(hasFilters({ status: ['assigned'] })).toBe(true)
  })

  it('filters by card, category and "no category"', () => {
    expect(ids({ card: '9002' })).toEqual([2])
    expect(ids({ category: 'c-1' })).toEqual([1])
    expect(ids({ category: 'none' })).toEqual([2, 3])
  })

  it('filters by amount range (signed cents)', () => {
    expect(ids({ minAmountCents: 1000 })).toEqual([1])
    expect(ids({ maxAmountCents: 500 })).toEqual([2, 3])
    expect(ids({ minAmountCents: -3000, maxAmountCents: 0 })).toEqual([3])
  })

  it('searches the description ignoring case', () => {
    expect(ids({ q: 'acme' })).toEqual([1, 3])
    expect(ids({ q: '  CAFE ' })).toEqual([2])
  })

  it('filters by date range, inclusive', () => {
    expect(ids({ from: '2025-12-10' })).toEqual([2, 3])
    expect(ids({ to: '2025-12-10' })).toEqual([1, 2])
    expect(ids({ from: '2025-12-04', to: '2025-12-04' })).toEqual([1])
  })

  it('combines filters', () => {
    expect(ids({ q: 'acme', status: ['skipped'] })).toEqual([3])
  })
})
