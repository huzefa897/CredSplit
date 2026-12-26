// Statement PDFs read into a group (phase 03). Money is integer cents: signed, positive adds to
// the amount owed (a purchase, fee or interest), negative reduces it (a payment or refund).
export type StatementStatus = 'in_review' | 'verified' | 'assigning' | 'finalised'

export type TransactionKind = 'purchase' | 'refund' | 'payment' | 'fee' | 'interest' | 'other'

export const TRANSACTION_KINDS: readonly TransactionKind[] = [
  'purchase',
  'refund',
  'payment',
  'fee',
  'interest',
  'other',
]

// What to do with the transactions a removed participant holds shares of: give those shares to
// one who stays, or unassign the transactions.
export type ShareResolution = { mode: 'give'; memberId: string } | { mode: 'unassign' }

// A participant who holds shares, and on how many transactions.
export interface ShareHolder {
  memberId: string
  rows: number
}

// A line of the PDF's own text that looks like a row and that no row accounts for.
export interface UnmatchedLine {
  page: number
  lineIndex: number
  text: string
}

export interface StatementCheck {
  // balance_chain, statement_arithmetic, declared_totals, coverage, row_sanity
  name: string
  passed: boolean
  detail: string
  // The rows that fail it.
  rowIds: number[]
  unmatchedLines: UnmatchedLine[]
}

export interface Statement {
  id: string
  groupId: string
  status: StatementStatus
  issuer: string
  accountLast4: string | null
  periodStart: string
  periodEnd: string
  openingBalanceCents: number
  closingBalanceCents: number
  rowCount: number
  // Every row assigned: the create journey is over.
  assignmentComplete: boolean
  correctionsCount: number
  verifiedAt: string | null
  createdAt: string
}

export interface Correction {
  id: number
  rowId: number | null
  action: 'edit' | 'add' | 'remove' | 'total' | 'kind'
  field: string
  before: unknown
  after: unknown
  actorName: string
  at: string
}

export interface StatementWarning {
  code: string
  statementId: string
  periodStart: string
  periodEnd: string
}

export interface StatementDetail extends Statement {
  declaredTotals: Record<string, number>
  // Sent back with every write: a stale one is refused (another tab changed the statement).
  version: number
  parserVersion: string
  checks: StatementCheck[]
  unmatchedLines: UnmatchedLine[]
  // Rows whose kind the parser guessed: confirm them before the statement can verify.
  kindReviewRowIds: number[]
  participantIds: string[]
  corrections: Correction[]
  warnings: StatementWarning[]
}

export interface StatementRow {
  id: number
  position: number
  date: string
  transactionDate: string | null
  description: string
  amountCents: number
  balanceCents: number | null
  kind: TransactionKind
  kindNeedsReview: boolean
  cardLast4: string | null
  page: number
  lineIndex: number
  // What the PDF itself says on this line.
  sourceText: string
  origin: 'parsed' | 'added'
}

export interface UploadInput {
  file: File
  // The statement this file replaces (same account and period, not finalised).
  replaces?: string
  // The group uses another account: say yes to switch to this statement's.
  confirmAccount?: boolean
}

export interface RowChanges {
  date?: string
  description?: string
  amountCents?: number
  balanceCents?: number | null
  kind?: TransactionKind
}

export interface NewRow {
  page: number
  lineIndex: number
  date: string
  description: string
  amountCents: number
  balanceCents: number | null
  kind: TransactionKind
}
