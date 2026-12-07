import { vi } from 'vitest'

import type {
  Statement,
  StatementDetail,
  StatementRow,
  UploadAttempt,
} from '@/features/statements/types/statement'

// A fake statementService. Use it with
//   vi.mock('@/features/statements/services/statement.service', () => import('@/test/mocks/statementService'))
// and call resetStatementService() in beforeEach.

export const testStatement: Statement = {
  id: 's-1',
  groupId: 'g-1',
  status: 'verified',
  issuer: 'ANZ',
  accountLast4: '9000',
  periodStart: '2025-12-04',
  periodEnd: '2026-01-03',
  openingBalanceCents: 100000,
  closingBalanceCents: 150000,
  rowCount: 2,
  correctionsCount: 0,
  verifiedAt: '2026-12-06T00:00:00Z',
  createdAt: '2026-12-06T00:00:00Z',
}

export const testChecks = [
  'balance_chain',
  'statement_arithmetic',
  'declared_totals',
  'coverage',
  'row_sanity',
].map((name) => ({ name, passed: true, detail: 'ok', rowIds: [], unmatchedLines: [] }))

export const testStatementDetail: StatementDetail = {
  ...testStatement,
  declaredTotals: { debits: 60000, interest: 0, credits: 10000 },
  version: 1,
  parserVersion: '1',
  checks: testChecks,
  unmatchedLines: [],
  kindReviewRowIds: [],
  participantIds: [],
  corrections: [],
  warnings: [],
}

// The same statement with its balance chain broken at row 2, and one PDF line no row covers.
export const testReviewDetail: StatementDetail = {
  ...testStatementDetail,
  status: 'in_review',
  verifiedAt: null,
  checks: testChecks.map((c) =>
    c.name === 'balance_chain'
      ? { ...c, passed: false, detail: '1 row(s) break the chain', rowIds: [2] }
      : c.name === 'coverage'
        ? {
            ...c,
            passed: false,
            detail: '1 dated line(s) in the PDF text are neither parsed nor logged',
            unmatchedLines: [
              { page: 2, lineIndex: 7, text: '05/12/2025 05/12/2025 9001 SHOP 5.00' },
            ],
          }
        : c,
  ),
  unmatchedLines: [{ page: 2, lineIndex: 7, text: '05/12/2025 05/12/2025 9001 SHOP 5.00' }],
}

export const testRows: StatementRow[] = [
  {
    id: 1,
    position: 0,
    date: '2025-12-04',
    transactionDate: '2025-12-02',
    description: 'ACME GROCER 0001 TESTVILLE',
    amountCents: 4590,
    balanceCents: 104590,
    kind: 'purchase',
    kindNeedsReview: false,
    cardLast4: '9001',
    page: 2,
    lineIndex: 5,
    sourceText: '04/12/2025 02/12/2025 9001 ACME GROCER 0001 TESTVILLE 45.90 1,045.90',
    origin: 'parsed',
  },
  {
    id: 2,
    position: 1,
    date: '2025-12-08',
    transactionDate: '2025-12-08',
    description: 'PAYMENT - THANK YOU',
    amountCents: -50000,
    balanceCents: 54590,
    kind: 'payment',
    kindNeedsReview: false,
    cardLast4: '9000',
    page: 2,
    lineIndex: 6,
    sourceText: '08/12/2025 08/12/2025 9000 PAYMENT - THANK YOU 500.00 CR 545.90',
    origin: 'parsed',
  },
]

export const testAttempt: UploadAttempt = {
  id: 1,
  fileName: 'december.pdf',
  size: 12345,
  result: 'verified',
  reasonCode: '',
  checksSummary: { balance_chain: true },
  statementId: 's-1',
  at: '2026-12-06T00:00:00Z',
}

export const statementService = {
  list: vi.fn(),
  attempts: vi.fn(),
  get: vi.fn(),
  rows: vi.fn(),
  upload: vi.fn(),
  editRow: vi.fn(),
  addRow: vi.fn(),
  removeRow: vi.fn(),
  setDeclaredTotals: vi.fn(),
  confirmKinds: vi.fn(),
  setParticipants: vi.fn(),
  reprocess: vi.fn(),
  discard: vi.fn(),
  pdf: vi.fn(),
}

export function resetStatementService() {
  statementService.list.mockReset().mockResolvedValue([testStatement])
  statementService.attempts.mockReset().mockResolvedValue([testAttempt])
  statementService.get.mockReset().mockResolvedValue(testStatementDetail)
  statementService.rows.mockReset().mockResolvedValue(testRows)
  statementService.upload.mockReset().mockResolvedValue(testStatementDetail)
  for (const name of [
    'editRow',
    'addRow',
    'removeRow',
    'setDeclaredTotals',
    'confirmKinds',
    'setParticipants',
    'reprocess',
  ] as const) {
    statementService[name].mockReset().mockResolvedValue(testStatementDetail)
  }
  statementService.discard.mockReset().mockResolvedValue(undefined)
  statementService.pdf
    .mockReset()
    .mockResolvedValue(new Blob(['%PDF-'], { type: 'application/pdf' }))
}

resetStatementService()
