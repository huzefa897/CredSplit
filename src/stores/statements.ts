import { ref, watch } from 'vue'
import { defineStore } from 'pinia'

import { ApiError, apiErrorMessage } from '@/services/apiError'
import { statementService } from '@/services/statement.service'
import { useAuthStore } from '@/stores/auth'
import type {
  NewRow,
  RowChanges,
  Statement,
  StatementDetail,
  StatementRow,
  UploadAttempt,
  UploadInput,
} from '@/types/statement'

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

// What a refused upload or write means to a person, by the backend's code.
const MESSAGES: Record<string, string> = {
  not_pdf: "This isn't a PDF file.",
  too_large: 'This file is larger than 10 MB.',
  too_many_pages: 'This PDF has more than 30 pages.',
  encrypted: 'This PDF is password protected. Remove the password and upload it again.',
  no_text_layer: "This PDF is a scan or an image, which can't be read yet.",
  unsupported_format: "This bank's statements aren't supported yet.",
  duplicate_file: 'You have already uploaded this exact file.',
  same_period: 'There is already a statement for this account and period.',
  account_changed: 'This statement is for a different account than the group uses.',
  group_archived: 'This group is archived. Restore it to change it.',
  stale: 'This statement was changed somewhere else, so it has been reloaded. Try again.',
  statement_locked: "This statement is verified, so its rows can't change.",
  statement_finalised: 'This statement is finalised and cannot change.',
  statement_not_verified: 'Verify the statement before choosing who shares it.',
  total_already_read: 'This total was read from the PDF, so it cannot be typed in.',
}

export function statementErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.kind === 'conflict' || error.kind === 'invalid-request') {
      const message = error.code ? MESSAGES[error.code] : undefined
      if (message) return message
    }
    if (error.kind === 'invalid-request') {
      const first = Object.values(error.fieldErrors)[0]
      if (first) return first
    }
    if (error.kind === 'not-found') return 'This statement no longer exists.'
  }
  return apiErrorMessage(error)
}

// A refused upload, with what the screen needs to offer the next step: the existing statement
// to open (`statementId`), whether it can be replaced, or the account to switch to.
export class UploadRefused extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    readonly statementId: string | null = null,
    readonly canReplace = false,
    readonly currentAccount: string | null = null,
    readonly newAccount: string | null = null,
  ) {
    super(message)
    this.name = 'UploadRefused'
  }
}

function refusal(error: unknown): UploadRefused {
  const details = error instanceof ApiError ? error.details : {}
  const text = (key: string) => (typeof details[key] === 'string' ? details[key] : null)
  return new UploadRefused(
    statementErrorMessage(error),
    error instanceof ApiError ? error.code : null,
    text('statementId'),
    details.canReplace === true,
    text('current'),
    text('new'),
  )
}

// A group's statements and the one being looked at, with its rows. Writes call the backend and
// change state only from what it answers: every write returns the whole statement.
export const useStatementsStore = defineStore('statements', () => {
  const authStore = useAuthStore()

  const statements = ref<Statement[]>([])
  const statementsGroupId = ref<string | null>(null)
  const statementsStatus = ref<LoadStatus>('idle')
  const statementsError = ref<string | null>(null)

  const attempts = ref<UploadAttempt[]>([])
  const attemptsStatus = ref<LoadStatus>('idle')
  const attemptsError = ref<string | null>(null)

  const current = ref<StatementDetail | null>(null)
  const rows = ref<StatementRow[]>([])
  const currentStatus = ref<LoadStatus>('idle')
  const currentError = ref<string | null>(null)

  // Bumped by clear(): an answer that started before it is for a previous person.
  let epoch = 0
  // The latest call of each kind: an earlier one that answers late must not replace it.
  let listRequest = 0
  let attemptRequest = 0
  let currentRequest = 0

  async function loadStatements(groupId: string) {
    const mine = epoch
    const request = ++listRequest
    if (statementsGroupId.value !== groupId) statements.value = []
    statementsGroupId.value = groupId
    statementsStatus.value = 'loading'
    statementsError.value = null
    try {
      const result = await statementService.list(groupId)
      if (mine !== epoch || request !== listRequest) return
      statements.value = result
      statementsStatus.value = 'ready'
    } catch (err) {
      if (mine !== epoch || request !== listRequest) return
      statementsError.value = statementErrorMessage(err)
      statementsStatus.value = 'error'
    }
  }

  async function loadAttempts(groupId: string) {
    const mine = epoch
    const request = ++attemptRequest
    attemptsStatus.value = 'loading'
    attemptsError.value = null
    try {
      const result = await statementService.attempts(groupId)
      if (mine !== epoch || request !== attemptRequest) return
      attempts.value = result
      attemptsStatus.value = 'ready'
    } catch (err) {
      if (mine !== epoch || request !== attemptRequest) return
      attemptsError.value = statementErrorMessage(err)
      attemptsStatus.value = 'error'
    }
  }

  async function loadStatement(id: string) {
    const mine = epoch
    const request = ++currentRequest
    // Another statement's rows must never show under this one while it loads.
    if (current.value?.id !== id) {
      current.value = null
      rows.value = []
    }
    currentStatus.value = 'loading'
    currentError.value = null
    try {
      const [detail, list] = await Promise.all([
        statementService.get(id),
        statementService.rows(id),
      ])
      if (mine !== epoch || request !== currentRequest) return
      current.value = detail
      rows.value = list
      currentStatus.value = 'ready'
    } catch (err) {
      if (mine !== epoch || request !== currentRequest) return
      current.value = null
      rows.value = []
      currentError.value = statementErrorMessage(err)
      currentStatus.value = 'error'
    }
  }

  // The list row of a statement that changed follows the answer.
  function syncList(detail: StatementDetail) {
    const index = statements.value.findIndex((s) => s.id === detail.id)
    if (index >= 0) {
      const { id: _id, ...summary } = detail
      statements.value[index] = {
        ...statements.value[index]!,
        ...pickSummary(summary),
        rowCount: detail.rowCount,
      }
    }
  }

  function pickSummary(detail: Omit<StatementDetail, 'id'>): Omit<Statement, 'id' | 'groupId'> {
    return {
      status: detail.status,
      issuer: detail.issuer,
      accountLast4: detail.accountLast4,
      periodStart: detail.periodStart,
      periodEnd: detail.periodEnd,
      openingBalanceCents: detail.openingBalanceCents,
      closingBalanceCents: detail.closingBalanceCents,
      rowCount: detail.rowCount,
      correctionsCount: detail.correctionsCount,
      verifiedAt: detail.verifiedAt,
      createdAt: detail.createdAt,
    }
  }

  // The rows change with a write (new ids, new order): read them again. A failure to do so leaves
  // the old rows, and the statement is flagged so the screen can say it needs a reload.
  async function refreshRows(id: string) {
    const mine = epoch
    const list = await statementService.rows(id)
    if (mine === epoch && current.value?.id === id) rows.value = list
  }

  async function apply(detail: StatementDetail) {
    syncList(detail)
    if (current.value?.id === detail.id || current.value === null) {
      current.value = detail
      currentStatus.value = 'ready'
      await refreshRows(detail.id).catch(() => {
        currentError.value = 'The rows could not be refreshed. Reload the statement.'
      })
    }
  }

  // The writes below throw the backend's refusal as an Error carrying a person-readable message,
  // so the form that made the request can show it inline and keep what was typed. A stale write
  // reloads the statement first, so the screen already shows what the other window did.
  async function write(
    id: string,
    action: () => Promise<StatementDetail>,
  ): Promise<StatementDetail> {
    const mine = epoch
    let detail: StatementDetail
    try {
      detail = await action()
    } catch (err) {
      if (!(err instanceof ApiError)) throw err
      if (err instanceof ApiError && err.code === 'stale') {
        await loadStatement(id).catch(() => undefined)
      }
      throw new Error(statementErrorMessage(err))
    }
    if (mine !== epoch) throw new Error('You signed out before this change finished.')
    await apply(detail)
    return detail
  }

  async function upload(groupId: string, input: UploadInput): Promise<StatementDetail> {
    const mine = epoch
    let detail: StatementDetail
    try {
      detail = await statementService.upload(groupId, input)
    } catch (err) {
      // The attempt is in the history either way.
      void loadAttempts(groupId)
      throw refusal(err)
    }
    if (mine !== epoch) throw new Error('You signed out before this upload finished.')
    current.value = detail
    currentStatus.value = 'ready'
    currentError.value = null
    rows.value = []
    await refreshRows(detail.id).catch(() => undefined)
    void loadStatements(groupId)
    void loadAttempts(groupId)
    return detail
  }

  function version(): number {
    if (!current.value) throw new Error('No statement is open.')
    return current.value.version
  }

  function open(id: string): string {
    if (!current.value || current.value.id !== id) throw new Error('No statement is open.')
    return id
  }

  const editRow = (id: string, rowId: number, changes: RowChanges) =>
    write(id, () => statementService.editRow(open(id), rowId, version(), changes))
  const addRow = (id: string, row: NewRow) =>
    write(id, () => statementService.addRow(open(id), version(), row))
  const removeRow = (id: string, rowId: number) =>
    write(id, () => statementService.removeRow(open(id), rowId, version()))
  const setDeclaredTotals = (id: string, totals: Record<string, number>) =>
    write(id, () => statementService.setDeclaredTotals(open(id), version(), totals))
  const confirmKinds = (id: string, rowIds: number[]) =>
    write(id, () => statementService.confirmKinds(open(id), version(), rowIds))
  const setParticipants = (id: string, memberIds: string[]) =>
    write(id, () => statementService.setParticipants(open(id), version(), memberIds))
  const reprocess = (id: string) => write(id, () => statementService.reprocess(open(id), version()))

  async function discard(id: string, groupId: string) {
    const mine = epoch
    try {
      await statementService.discard(id)
    } catch (err) {
      throw new Error(statementErrorMessage(err))
    }
    if (mine !== epoch) throw new Error('You signed out before this change finished.')
    statements.value = statements.value.filter((s) => s.id !== id)
    if (current.value?.id === id) {
      current.value = null
      rows.value = []
      currentStatus.value = 'idle'
    }
    void loadAttempts(groupId)
  }

  // The kept PDF, for the person to view. Never a public link.
  async function fetchPdf(id: string): Promise<Blob> {
    try {
      return await statementService.pdf(id)
    } catch (err) {
      throw new Error(statementErrorMessage(err))
    }
  }

  function clear() {
    epoch += 1
    statements.value = []
    statementsGroupId.value = null
    statementsStatus.value = 'idle'
    statementsError.value = null
    attempts.value = []
    attemptsStatus.value = 'idle'
    attemptsError.value = null
    current.value = null
    rows.value = []
    currentStatus.value = 'idle'
    currentError.value = null
  }

  // Like the groups store: the previous person's statements go as soon as the account changes.
  watch(
    () => authStore.user?.id ?? null,
    (userId, previousUserId) => {
      if (userId !== previousUserId) clear()
    },
    { flush: 'sync' },
  )

  return {
    statements,
    statementsStatus,
    statementsError,
    attempts,
    attemptsStatus,
    attemptsError,
    current,
    rows,
    currentStatus,
    currentError,
    loadStatements,
    loadAttempts,
    loadStatement,
    upload,
    editRow,
    addRow,
    removeRow,
    setDeclaredTotals,
    confirmKinds,
    setParticipants,
    reprocess,
    discard,
    fetchPdf,
    clear,
  }
})
