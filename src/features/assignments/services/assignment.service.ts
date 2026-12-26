import { api, apiGet, apiSend, toApiError } from '@/shared/services/api'
import { ApiError } from '@/shared/services/apiError'
import {
  ASSIGN_STATUSES,
  type Allocation,
  type AssignedRow,
  type AssignStatus,
  type Category,
  type PersonTotal,
  type Progress,
  type RowFilters,
  type StatementSummary,
  type ShareHolding,
  type SplitPreview,
  type WriteResult,
} from '@/features/assignments/types/assignment'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalid(what: string): never {
  throw new ApiError('invalid-response', `Unexpected ${what} response`)
}

// Money is whole cents: anything else is a malformed answer, never rounded into place.
function isCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
}

function isNullableCents(value: unknown): value is number | null {
  return value === null || isCents(value)
}

function parseHolding(data: unknown): ShareHolding {
  if (
    !isRecord(data) ||
    typeof data.memberId !== 'string' ||
    typeof data.shares !== 'number' ||
    !Number.isInteger(data.shares) ||
    !isCents(data.amountCents)
  ) {
    invalid('share')
  }
  return { memberId: data.memberId, shares: data.shares, amountCents: data.amountCents }
}

function parsePreview(data: unknown): SplitPreview {
  if (!isRecord(data) || !Array.isArray(data.parts) || !isCents(data.allocatedCents)) {
    invalid('split preview')
  }
  return { parts: data.parts.map(parseHolding), allocatedCents: data.allocatedCents }
}

export function parseAssignedRow(data: unknown): AssignedRow {
  if (
    !isRecord(data) ||
    typeof data.id !== 'number' ||
    typeof data.position !== 'number' ||
    typeof data.date !== 'string' ||
    !(data.transactionDate === null || typeof data.transactionDate === 'string') ||
    typeof data.description !== 'string' ||
    !isCents(data.amountCents) ||
    typeof data.kind !== 'string' ||
    !(data.cardLast4 === null || typeof data.cardLast4 === 'string') ||
    typeof data.status !== 'string' ||
    !ASSIGN_STATUSES.includes(data.status as AssignStatus) ||
    !(data.suggestedBy === null || data.suggestedBy === 'card_default') ||
    !(data.categoryId === null || typeof data.categoryId === 'string') ||
    !Array.isArray(data.shares) ||
    typeof data.version !== 'number' ||
    !(data.refundCandidateId === null || typeof data.refundCandidateId === 'number')
  ) {
    invalid('transaction')
  }
  return {
    id: data.id,
    position: data.position,
    date: data.date,
    transactionDate: data.transactionDate,
    description: data.description,
    amountCents: data.amountCents,
    kind: data.kind,
    cardLast4: data.cardLast4,
    status: data.status as AssignStatus,
    suggestedBy: data.suggestedBy,
    categoryId: data.categoryId,
    shares: data.shares.map(parseHolding),
    version: data.version,
    refundCandidateId: data.refundCandidateId,
  }
}

export function parseProgress(data: unknown): Progress {
  const keys = ['total', 'assigned', 'suggested', 'skipped', 'unassigned'] as const
  if (!isRecord(data) || keys.some((k) => typeof data[k] !== 'number')) invalid('progress')
  const d = data as Record<(typeof keys)[number], number>
  return {
    total: d.total,
    assigned: d.assigned,
    suggested: d.suggested,
    skipped: d.skipped,
    unassigned: d.unassigned,
  }
}

export function parseCategory(data: unknown): Category {
  if (
    !isRecord(data) ||
    typeof data.id !== 'string' ||
    typeof data.name !== 'string' ||
    typeof data.archived !== 'boolean'
  ) {
    invalid('category')
  }
  return { id: data.id, name: data.name, archived: data.archived }
}

export function parseWriteResult(data: unknown): WriteResult {
  if (
    !isRecord(data) ||
    !Array.isArray(data.rows) ||
    typeof data.canUndo !== 'boolean' ||
    typeof data.canRedo !== 'boolean' ||
    typeof data.status !== 'string' ||
    typeof data.version !== 'number'
  ) {
    invalid('assignment')
  }
  return {
    rows: data.rows.map(parseAssignedRow),
    progress: parseProgress(data.progress),
    canUndo: data.canUndo,
    canRedo: data.canRedo,
    status: data.status,
    version: data.version,
  }
}

export interface AssignmentState {
  progress: Progress
  canUndo: boolean
  canRedo: boolean
  status: string
  version: number
}

function parseState(data: unknown): AssignmentState {
  if (
    !isRecord(data) ||
    typeof data.canUndo !== 'boolean' ||
    typeof data.canRedo !== 'boolean' ||
    typeof data.status !== 'string' ||
    typeof data.version !== 'number'
  ) {
    invalid('progress')
  }
  return {
    progress: parseProgress(data),
    canUndo: data.canUndo,
    canRedo: data.canRedo,
    status: data.status,
    version: data.version,
  }
}

function parsePage(data: unknown): { next: string | null; results: AssignedRow[] } {
  if (
    !isRecord(data) ||
    !Array.isArray(data.results) ||
    !(data.next === null || typeof data.next === 'string')
  ) {
    invalid('transaction list')
  }
  return { next: data.next, results: data.results.map(parseAssignedRow) }
}

function query(filters: RowFilters, page: number): string {
  const params = new URLSearchParams({ pageSize: '500', page: String(page) })
  if (filters.status?.length) params.set('status', filters.status.join(','))
  if (filters.card) params.set('card', filters.card)
  if (filters.category) params.set('category', filters.category)
  if (filters.minAmountCents !== undefined) params.set('minAmount', String(filters.minAmountCents))
  if (filters.maxAmountCents !== undefined) params.set('maxAmount', String(filters.maxAmountCents))
  if (filters.q) params.set('q', filters.q)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  return params.toString()
}

function parsePerson(data: unknown): PersonTotal {
  if (
    !isRecord(data) ||
    typeof data.memberId !== 'string' ||
    typeof data.name !== 'string' ||
    !isCents(data.totalCents) ||
    typeof data.rowCount !== 'number'
  ) {
    invalid('person total')
  }
  return {
    memberId: data.memberId,
    name: data.name,
    totalCents: data.totalCents,
    rowCount: data.rowCount,
  }
}

export function parseSummary(data: unknown): StatementSummary {
  if (
    !isRecord(data) ||
    typeof data.month !== 'string' ||
    typeof data.periodStart !== 'string' ||
    typeof data.periodEnd !== 'string' ||
    typeof data.complete !== 'boolean' ||
    !isCents(data.paymentsCents) ||
    !isCents(data.spentCents) ||
    !isNullableCents(data.openingBalanceCents) ||
    !isNullableCents(data.closingBalanceCents) ||
    !Array.isArray(data.people)
  ) {
    invalid('summary')
  }
  return {
    month: data.month,
    periodStart: data.periodStart,
    periodEnd: data.periodEnd,
    complete: data.complete,
    progress: parseProgress(data.progress),
    paymentsCents: data.paymentsCents,
    spentCents: data.spentCents,
    openingBalanceCents: data.openingBalanceCents,
    closingBalanceCents: data.closingBalanceCents,
    people: data.people.map(parsePerson),
  }
}

const base = (id: string) => `/statements/${id}/assignments`

// Every write names the statement version it was made against and, when it knows them, the
// version of each row it changes: a change somewhere else is refused (409), never overwritten.
interface Context {
  version: number
  rowVersions?: Record<string, number>
}

export const assignmentService = {
  // Every row of the statement (500 to a page, so usually one request).
  async rows(statementId: string, filters: RowFilters = {}): Promise<AssignedRow[]> {
    const all: AssignedRow[] = []
    for (let page = 1; ; page++) {
      const result = await apiGet(`${base(statementId)}/?${query(filters, page)}`, parsePage)
      all.push(...result.results)
      if (result.next === null) return all
    }
  },
  summary: (statementId: string): Promise<StatementSummary> =>
    apiGet(`/statements/${statementId}/summary/`, parseSummary),
  state: (statementId: string): Promise<AssignmentState> =>
    apiGet(`/statements/${statementId}/progress/`, parseState),
  assign: (
    id: string,
    rowIds: number[],
    allocation: Allocation,
    ctx: Context,
    categoryId?: string | null,
  ): Promise<WriteResult> =>
    apiSend(
      'post',
      `${base(id)}/`,
      { rowIds, allocation, ...ctx, ...(categoryId === undefined ? {} : { categoryId }) },
      parseWriteResult,
    ),
  skip: (id: string, rowIds: number[], ctx: Context): Promise<WriteResult> =>
    apiSend('post', `${base(id)}/skip/`, { rowIds, ...ctx }, parseWriteResult),
  unskip: (id: string, rowIds: number[], ctx: Context): Promise<WriteResult> =>
    apiSend('post', `${base(id)}/unskip/`, { rowIds, ...ctx }, parseWriteResult),
  setCategory: (
    id: string,
    rowIds: number[],
    categoryId: string | null,
    ctx: Context,
  ): Promise<WriteResult> =>
    apiSend('post', `${base(id)}/category/`, { rowIds, categoryId, ...ctx }, parseWriteResult),
  // rowIds left out: every suggested row.
  acceptSuggestions: (id: string, ctx: Context, rowIds?: number[]): Promise<WriteResult> =>
    apiSend(
      'post',
      `${base(id)}/accept-suggestions/`,
      { ...ctx, ...(rowIds ? { rowIds } : {}) },
      parseWriteResult,
    ),
  // Each holder's part of an amount: the backend does the division, nothing is saved.
  previewSplit: (id: string, amountCents: number, allocation: Allocation): Promise<SplitPreview> =>
    apiSend('post', `${base(id)}/preview/`, { amountCents, allocation }, parsePreview),
  suggest: (id: string, ctx: Context): Promise<WriteResult> =>
    apiSend('post', `${base(id)}/suggest/`, ctx, parseWriteResult),
  undo: (id: string, ctx: Context): Promise<WriteResult> =>
    apiSend('post', `${base(id)}/undo/`, ctx, parseWriteResult),
  redo: (id: string, ctx: Context): Promise<WriteResult> =>
    apiSend('post', `${base(id)}/redo/`, ctx, parseWriteResult),

  categories: (includeArchived = false): Promise<Category[]> =>
    apiGet(`/categories/${includeArchived ? '?includeArchived=1' : ''}`, (data) => {
      if (!Array.isArray(data)) invalid('category list')
      return data.map(parseCategory)
    }),
  createCategory: (name: string): Promise<Category> =>
    apiSend('post', '/categories/', { name }, parseCategory),
  updateCategory: (id: string, changes: { name?: string; archived?: boolean }): Promise<Category> =>
    apiSend('patch', `/categories/${id}/`, changes, parseCategory),
  deleteCategory: async (id: string): Promise<void> => {
    try {
      await api.delete(`/categories/${id}/`)
    } catch (error) {
      throw toApiError(error)
    }
  },
}
