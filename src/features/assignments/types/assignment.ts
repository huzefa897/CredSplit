// Who owns each transaction of a statement, in shares (phase 04). Amounts are worked out by the
// backend from shares; the app never sends one. Money is integer cents.
export type AssignStatus = 'unassigned' | 'suggested' | 'assigned' | 'skipped'

export const ASSIGN_STATUSES: readonly AssignStatus[] = [
  'unassigned',
  'suggested',
  'assigned',
  'skipped',
]

export interface ShareHolding {
  memberId: string
  shares: number
  // This holder's part of the row's amount, in cents (signed like the row). Worked out by the
  // backend; null only on a row just assigned here, until the backend's answer replaces it.
  amountCents: number | null
}

// What the backend says an allocation gives each holder of an amount, without saving anything.
export interface SplitPreview {
  parts: ShareHolding[]
  allocatedCents: number
}

export interface AssignedRow {
  id: number
  position: number
  date: string
  transactionDate: string | null
  description: string
  amountCents: number
  kind: string
  cardLast4: string | null
  status: AssignStatus
  // Where a suggestion came from; null otherwise.
  suggestedBy: 'card_default' | null
  categoryId: string | null
  shares: ShareHolding[]
  // How many times the assignment changed; sent back so a stale write is refused.
  version: number
  // The purchase this refund probably reverses (offered, never applied).
  refundCandidateId: number | null
}

export interface Category {
  id: string
  name: string
  archived: boolean
}

export interface Progress {
  total: number
  assigned: number
  suggested: number
  skipped: number
  unassigned: number
}

// "Combined": one share for each participant. A member: all the shares to them. Or any split.
export type Allocation =
  { combined: true } | { member: string } | { shares: Record<string, number> }

// What every write answers with: the rows that changed and where things now stand.
export interface WriteResult {
  rows: AssignedRow[]
  progress: Progress
  canUndo: boolean
  canRedo: boolean
  status: string
  version: number
}

export interface RowFilters {
  status?: AssignStatus[]
  card?: string
  // A category id, or 'none' for rows without one.
  category?: string
  minAmountCents?: number
  maxAmountCents?: number
  q?: string
  from?: string
  to?: string
}

// What one person owes for a statement (the month it closes in), worked out by the backend.
export interface PersonTotal {
  memberId: string
  name: string
  totalCents: number
  // How many transactions they hold a share of.
  rowCount: number
}

export interface StatementSummary {
  // "2025-12": the month the statement closes in.
  month: string
  periodStart: string
  periodEnd: string
  // Every transaction is assigned (suggested and skipped ones do not count).
  complete: boolean
  progress: Progress
  // Payments to the card: not expenses, so they are never in anyone's total.
  paymentsCents: number
  // Every non-payment row (assigned or not), and the card's balances (null when the statement
  // doesn't state them): opening + spent + payments = closing.
  spentCents: number
  openingBalanceCents: number | null
  closingBalanceCents: number | null
  people: PersonTotal[]
}
