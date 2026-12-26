import { vi } from 'vitest'

import type {
  AssignedRow,
  Category,
  Progress,
  StatementSummary,
  WriteResult,
} from '@/features/assignments/types/assignment'

// A fake assignmentService. Use it with
//   vi.mock('@/features/assignments/services/assignment.service', () => import('@/test/mocks/assignmentService'))
// and call resetAssignmentService() in beforeEach.

export const testCategories: Category[] = [
  { id: 'c-1', name: 'Groceries', archived: false },
  { id: 'c-2', name: 'Dining', archived: false },
  { id: 'c-3', name: 'Old', archived: true },
]

function row(id: number, cents: number, extra: Partial<AssignedRow> = {}): AssignedRow {
  return {
    id,
    position: id - 1,
    date: '2025-12-04',
    transactionDate: '2025-12-02',
    description: `SHOP ${id}`,
    amountCents: cents,
    kind: 'purchase',
    cardLast4: '9001',
    status: 'unassigned',
    suggestedBy: null,
    categoryId: null,
    shares: [],
    version: 0,
    refundCandidateId: null,
    ...extra,
  }
}

export const testAssignedRows: AssignedRow[] = [
  row(1, 4590),
  row(2, 14000),
  row(3, 450, {
    status: 'suggested',
    suggestedBy: 'card_default',
    shares: [{ memberId: 'm-1', shares: 1, amountCents: 450 }],
  }),
  row(4, -2500, { kind: 'refund', refundCandidateId: 1 }),
]

export const testSummary: StatementSummary = {
  month: '2025-12',
  periodStart: '2025-12-04',
  periodEnd: '2026-01-03',
  complete: true,
  progress: { total: 4, assigned: 4, suggested: 0, skipped: 0, unassigned: 0 },
  paymentsCents: -50000,
  spentCents: 18000,
  openingBalanceCents: 50000,
  closingBalanceCents: 18000,
  people: [
    { memberId: 'm-1', name: 'Alex', totalCents: 6000, rowCount: 3 },
    { memberId: 'm-2', name: 'Sam', totalCents: 12000, rowCount: 2 },
  ],
}

export function countsOf(rows: AssignedRow[]): Progress {
  const count = (s: string) => rows.filter((r) => r.status === s).length
  return {
    total: rows.length,
    assigned: count('assigned'),
    suggested: count('suggested'),
    skipped: count('skipped'),
    unassigned: count('unassigned'),
  }
}

export function result(rows: AssignedRow[], extra: Partial<WriteResult> = {}): WriteResult {
  return {
    rows,
    progress: countsOf(rows),
    canUndo: true,
    canRedo: false,
    status: 'assigning',
    version: 1,
    ...extra,
  }
}

export const assignmentService = {
  rows: vi.fn(),
  state: vi.fn(),
  summary: vi.fn(),
  assign: vi.fn(),
  skip: vi.fn(),
  unskip: vi.fn(),
  setCategory: vi.fn(),
  acceptSuggestions: vi.fn(),
  suggest: vi.fn(),
  previewSplit: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
  categories: vi.fn(),
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  deleteCategory: vi.fn(),
}

export function resetAssignmentService() {
  assignmentService.rows.mockReset().mockResolvedValue(testAssignedRows)
  assignmentService.summary.mockReset().mockResolvedValue(testSummary)
  assignmentService.state.mockReset().mockResolvedValue({
    progress: countsOf(testAssignedRows),
    canUndo: false,
    canRedo: false,
    status: 'verified',
    version: 1,
  })
  for (const name of [
    'assign',
    'skip',
    'unskip',
    'setCategory',
    'acceptSuggestions',
    'suggest',
    'undo',
    'redo',
  ] as const) {
    assignmentService[name].mockReset().mockResolvedValue(result([]))
  }
  // Suggesting is not on the undo stack, so it leaves canUndo as it was.
  assignmentService.suggest.mockReset().mockResolvedValue(result([], { canUndo: false }))
  assignmentService.previewSplit.mockReset().mockResolvedValue({ parts: [], allocatedCents: 0 })
  assignmentService.categories.mockReset().mockResolvedValue(testCategories)
  assignmentService.createCategory
    .mockReset()
    .mockImplementation((name: string) => Promise.resolve({ id: 'c-new', name, archived: false }))
  assignmentService.updateCategory
    .mockReset()
    .mockImplementation((id: string, changes: { name?: string; archived?: boolean }) =>
      Promise.resolve({ id, name: 'x', archived: false, ...changes }),
    )
  assignmentService.deleteCategory.mockReset().mockResolvedValue(undefined)
}
