import { ref } from 'vue'
import { defineStore } from 'pinia'

import { createSessionScope } from '@/shared/stores/sessionScope'
import { ApiError } from '@/shared/services/apiError'
import {
  SharesHeld,
  statementErrorMessage,
  toSharesHeld,
  UploadRefused,
} from '@/features/statements/utils/statementErrors'
import { statementService } from '@/features/statements/services/statement.service'
import { useAuthStore } from '@/features/auth'
import type {
  NewRow,
  RowChanges,
  ShareResolution,
  StatementDetail,
  StatementRow,
} from '@/features/statements/types/statement'

export { SharesHeld, UploadRefused, statementErrorMessage }

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

// A group's statements and the one being looked at, with its rows. Writes call the backend and
// change state only from what it answers: every write returns the whole statement.
export const useStatementsStore = defineStore('statements', () => {
  const authStore = useAuthStore()

  const current = ref<StatementDetail | null>(null)
  const rows = ref<StatementRow[]>([])
  const currentStatus = ref<LoadStatus>('idle')
  const currentError = ref<string | null>(null)

  // Answers that arrive after the account changed (or after a newer call) change nothing.
  const scope = createSessionScope(() => authStore.user?.id ?? null, clear)

  async function loadStatement(id: string) {
    const live = scope.begin('currentRequest')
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
      if (!live()) return
      current.value = detail
      rows.value = list
      currentStatus.value = 'ready'
    } catch (err) {
      if (!live()) return
      current.value = null
      rows.value = []
      currentError.value = statementErrorMessage(err)
      currentStatus.value = 'error'
    }
  }

  // The rows change with a write (new ids, new order): read them again. A failure to do so leaves
  // the old rows, and the statement is flagged so the screen can say it needs a reload.
  async function refreshRows(id: string) {
    const live = scope.begin()
    const list = await statementService.rows(id)
    if (live() && current.value?.id === id) rows.value = list
  }

  async function apply(detail: StatementDetail) {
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
    const live = scope.begin()
    let detail: StatementDetail
    try {
      detail = await action()
    } catch (err) {
      if (!(err instanceof ApiError)) throw err
      if (err instanceof ApiError && err.code === 'stale') {
        await loadStatement(id).catch(() => undefined)
      }
      throw toSharesHeld(err) ?? new Error(statementErrorMessage(err))
    }
    if (!live()) throw new Error('You signed out before this change finished.')
    await apply(detail)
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
  const setParticipants = (id: string, memberIds: string[], resolution?: ShareResolution) =>
    write(id, () => statementService.setParticipants(open(id), version(), memberIds, resolution))
  const reprocess = (id: string) => write(id, () => statementService.reprocess(open(id), version()))

  async function discard(id: string) {
    const live = scope.begin()
    try {
      await statementService.discard(id)
    } catch (err) {
      throw new Error(statementErrorMessage(err))
    }
    if (!live()) throw new Error('You signed out before this change finished.')
    if (current.value?.id === id) {
      current.value = null
      rows.value = []
      currentStatus.value = 'idle'
    }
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
    scope.invalidate()
    current.value = null
    rows.value = []
    currentStatus.value = 'idle'
    currentError.value = null
  }

  return {
    current,
    rows,
    currentStatus,
    currentError,
    loadStatement,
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
