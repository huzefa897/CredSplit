import { api, apiGet, apiSend, toApiError } from '@/shared/services/api'
import { ApiError } from '@/shared/services/apiError'
import {
  TRANSACTION_KINDS,
  type AttemptResult,
  type Correction,
  type NewRow,
  type RowChanges,
  type Statement,
  type StatementCheck,
  type StatementDetail,
  type StatementRow,
  type StatementStatus,
  type StatementWarning,
  type TransactionKind,
  type UnmatchedLine,
  type UploadAttempt,
  type UploadInput,
} from '@/features/statements/types/statement'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalid(what: string): never {
  throw new ApiError('invalid-response', `Unexpected ${what} response`)
}

const STATUSES: readonly string[] = ['in_review', 'verified', 'assigning', 'finalised']
const RESULTS: readonly string[] = ['verified', 'in_review', 'refused', 'replaced', 'discarded']
const ACTIONS: readonly string[] = ['edit', 'add', 'remove', 'total', 'kind']

// Money is whole cents: anything else is a malformed answer, never rounded into place.
function isCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isNumberList(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'number')
}

export function parseStatement(data: unknown): Statement {
  if (
    !isRecord(data) ||
    typeof data.id !== 'string' ||
    typeof data.groupId !== 'string' ||
    typeof data.status !== 'string' ||
    !STATUSES.includes(data.status) ||
    typeof data.issuer !== 'string' ||
    !isNullableString(data.accountLast4) ||
    typeof data.periodStart !== 'string' ||
    typeof data.periodEnd !== 'string' ||
    !isCents(data.openingBalanceCents) ||
    !isCents(data.closingBalanceCents) ||
    typeof data.rowCount !== 'number' ||
    typeof data.correctionsCount !== 'number' ||
    !isNullableString(data.verifiedAt) ||
    typeof data.createdAt !== 'string'
  ) {
    invalid('statement')
  }
  return {
    id: data.id,
    groupId: data.groupId,
    status: data.status as StatementStatus,
    issuer: data.issuer,
    accountLast4: data.accountLast4,
    periodStart: data.periodStart,
    periodEnd: data.periodEnd,
    openingBalanceCents: data.openingBalanceCents,
    closingBalanceCents: data.closingBalanceCents,
    rowCount: data.rowCount,
    correctionsCount: data.correctionsCount,
    verifiedAt: data.verifiedAt,
    createdAt: data.createdAt,
  }
}

function parseUnmatchedLine(data: unknown): UnmatchedLine {
  if (
    !isRecord(data) ||
    typeof data.page !== 'number' ||
    typeof data.lineIndex !== 'number' ||
    typeof data.text !== 'string'
  ) {
    invalid('statement line')
  }
  return { page: data.page, lineIndex: data.lineIndex, text: data.text }
}

function parseCheck(data: unknown): StatementCheck {
  if (
    !isRecord(data) ||
    typeof data.name !== 'string' ||
    typeof data.passed !== 'boolean' ||
    typeof data.detail !== 'string' ||
    !isNumberList(data.rowIds) ||
    !Array.isArray(data.unmatchedLines)
  ) {
    invalid('statement check')
  }
  return {
    name: data.name,
    passed: data.passed,
    detail: data.detail,
    rowIds: data.rowIds,
    unmatchedLines: data.unmatchedLines.map(parseUnmatchedLine),
  }
}

function parseCorrection(data: unknown): Correction {
  if (
    !isRecord(data) ||
    typeof data.id !== 'number' ||
    !(data.rowId === null || typeof data.rowId === 'number') ||
    typeof data.action !== 'string' ||
    !ACTIONS.includes(data.action) ||
    typeof data.field !== 'string' ||
    typeof data.actorName !== 'string' ||
    typeof data.at !== 'string'
  ) {
    invalid('correction')
  }
  return {
    id: data.id,
    rowId: data.rowId,
    action: data.action as Correction['action'],
    field: data.field,
    before: data.before,
    after: data.after,
    actorName: data.actorName,
    at: data.at,
  }
}

function parseWarning(data: unknown): StatementWarning {
  if (
    !isRecord(data) ||
    typeof data.code !== 'string' ||
    typeof data.statementId !== 'string' ||
    typeof data.periodStart !== 'string' ||
    typeof data.periodEnd !== 'string'
  ) {
    invalid('statement warning')
  }
  return {
    code: data.code,
    statementId: data.statementId,
    periodStart: data.periodStart,
    periodEnd: data.periodEnd,
  }
}

export function parseStatementDetail(data: unknown): StatementDetail {
  const statement = parseStatement(data)
  if (
    !isRecord(data) ||
    !isRecord(data.declaredTotals) ||
    !Object.values(data.declaredTotals).every(isCents) ||
    typeof data.version !== 'number' ||
    typeof data.parserVersion !== 'string' ||
    !Array.isArray(data.checks) ||
    !Array.isArray(data.unmatchedLines) ||
    !isNumberList(data.kindReviewRowIds) ||
    !Array.isArray(data.participantIds) ||
    !data.participantIds.every((id) => typeof id === 'string') ||
    !Array.isArray(data.corrections) ||
    !Array.isArray(data.warnings)
  ) {
    invalid('statement')
  }
  return {
    ...statement,
    declaredTotals: data.declaredTotals as Record<string, number>,
    version: data.version,
    parserVersion: data.parserVersion,
    checks: data.checks.map(parseCheck),
    unmatchedLines: data.unmatchedLines.map(parseUnmatchedLine),
    kindReviewRowIds: data.kindReviewRowIds,
    participantIds: data.participantIds as string[],
    corrections: data.corrections.map(parseCorrection),
    warnings: data.warnings.map(parseWarning),
  }
}

export function parseRow(data: unknown): StatementRow {
  if (
    !isRecord(data) ||
    typeof data.id !== 'number' ||
    typeof data.position !== 'number' ||
    typeof data.date !== 'string' ||
    !isNullableString(data.transactionDate) ||
    typeof data.description !== 'string' ||
    !isCents(data.amountCents) ||
    !(data.balanceCents === null || isCents(data.balanceCents)) ||
    typeof data.kind !== 'string' ||
    !TRANSACTION_KINDS.includes(data.kind as TransactionKind) ||
    typeof data.kindNeedsReview !== 'boolean' ||
    !isNullableString(data.cardLast4) ||
    typeof data.page !== 'number' ||
    typeof data.lineIndex !== 'number' ||
    typeof data.sourceText !== 'string' ||
    (data.origin !== 'parsed' && data.origin !== 'added')
  ) {
    invalid('statement row')
  }
  return {
    id: data.id,
    position: data.position,
    date: data.date,
    transactionDate: data.transactionDate,
    description: data.description,
    amountCents: data.amountCents,
    balanceCents: data.balanceCents,
    kind: data.kind as TransactionKind,
    kindNeedsReview: data.kindNeedsReview,
    cardLast4: data.cardLast4,
    page: data.page,
    lineIndex: data.lineIndex,
    sourceText: data.sourceText,
    origin: data.origin,
  }
}

function parseRows(data: unknown): StatementRow[] {
  if (!Array.isArray(data)) invalid('statement rows')
  return data.map(parseRow)
}

export function parseAttempt(data: unknown): UploadAttempt {
  if (
    !isRecord(data) ||
    typeof data.id !== 'number' ||
    typeof data.fileName !== 'string' ||
    typeof data.size !== 'number' ||
    typeof data.result !== 'string' ||
    !RESULTS.includes(data.result) ||
    typeof data.reasonCode !== 'string' ||
    !isRecord(data.checksSummary) ||
    !isNullableString(data.statementId) ||
    typeof data.at !== 'string'
  ) {
    invalid('upload attempt')
  }
  return {
    id: data.id,
    fileName: data.fileName,
    size: data.size,
    result: data.result as AttemptResult,
    reasonCode: data.reasonCode,
    checksSummary: data.checksSummary as Record<string, boolean>,
    statementId: data.statementId,
    at: data.at,
  }
}

// A safety stop: 50 pages of 20 is far more than anyone has.
const MAX_PAGES = 50

// The backend pages these lists; every page is read so nothing is silently missing.
async function listAll<T>(path: string, parseItem: (data: unknown) => T): Promise<T[]> {
  const parsePage = (data: unknown) => {
    if (!isRecord(data) || !Array.isArray(data.results)) invalid('list')
    return { items: data.results.map(parseItem), hasNext: typeof data.next === 'string' }
  }
  const items: T[] = []
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await apiGet(page === 1 ? path : `${path}?page=${page}`, parsePage)
    items.push(...result.items)
    if (!result.hasNext) return items
  }
  throw new ApiError('invalid-response', 'Unexpected list response')
}

function uploadForm(input: UploadInput): FormData {
  const form = new FormData()
  form.append('file', input.file)
  if (input.replaces) form.append('replaces', input.replaces)
  if (input.confirmAccount) form.append('confirmAccount', 'true')
  return form
}

const noBody = () => undefined

export const statementService = {
  list: (groupId: string): Promise<Statement[]> =>
    listAll(`/groups/${groupId}/statements/`, parseStatement),
  attempts: (groupId: string): Promise<UploadAttempt[]> =>
    listAll(`/groups/${groupId}/upload-attempts/`, parseAttempt),
  get: (id: string): Promise<StatementDetail> => apiGet(`/statements/${id}/`, parseStatementDetail),
  rows: (id: string): Promise<StatementRow[]> => apiGet(`/statements/${id}/rows/`, parseRows),
  upload: (groupId: string, input: UploadInput): Promise<StatementDetail> =>
    apiSend('post', `/groups/${groupId}/statements/`, uploadForm(input), parseStatementDetail),
  editRow: (
    id: string,
    rowId: number,
    version: number,
    changes: RowChanges,
  ): Promise<StatementDetail> =>
    apiSend(
      'patch',
      `/statements/${id}/rows/${rowId}/`,
      { version, ...changes },
      parseStatementDetail,
    ),
  addRow: (id: string, version: number, row: NewRow): Promise<StatementDetail> =>
    apiSend('post', `/statements/${id}/rows/`, { version, ...row }, parseStatementDetail),
  removeRow: (id: string, rowId: number, version: number): Promise<StatementDetail> =>
    apiSend('delete', `/statements/${id}/rows/${rowId}/`, { version }, parseStatementDetail),
  setDeclaredTotals: (
    id: string,
    version: number,
    declaredTotals: Record<string, number>,
  ): Promise<StatementDetail> =>
    apiSend('patch', `/statements/${id}/`, { version, declaredTotals }, parseStatementDetail),
  confirmKinds: (id: string, version: number, rowIds: number[]): Promise<StatementDetail> =>
    apiSend('post', `/statements/${id}/confirm-kinds/`, { version, rowIds }, parseStatementDetail),
  setParticipants: (id: string, version: number, memberIds: string[]): Promise<StatementDetail> =>
    apiSend('put', `/statements/${id}/participants/`, { version, memberIds }, parseStatementDetail),
  reprocess: (id: string, version: number): Promise<StatementDetail> =>
    apiSend('post', `/statements/${id}/reprocess/`, { version }, parseStatementDetail),
  discard: (id: string): Promise<void> =>
    apiSend('delete', `/statements/${id}/`, undefined, noBody),
  // The kept PDF, fetched with the person's sign-in. There is never a public link to it.
  pdf: async (id: string): Promise<Blob> => {
    try {
      return (await api.get<Blob>(`/statements/${id}/pdf/`, { responseType: 'blob' })).data
    } catch (error) {
      throw toApiError(error)
    }
  },
}
