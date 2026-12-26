import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { createSessionScope } from '@/shared/stores/sessionScope'
import { ApiError } from '@/shared/services/apiError'
import { useAuthStore } from '@/features/auth'
import { assignmentService } from '@/features/assignments/services/assignment.service'
import { assignmentErrorMessage, isStaleCode } from '@/features/assignments/utils/assignmentErrors'
import type {
  Allocation,
  AssignedRow,
  Category,
  Progress,
  ShareHolding,
  SplitPreview,
  StatementSummary,
  WriteResult,
} from '@/features/assignments/types/assignment'

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'
// 'saving' while a change is on its way, 'saved' once the backend confirmed it, 'error' if not.
export type SaveState = 'idle' | 'saving' | 'saved' | 'error'

// One statement's transactions and who owns them. A change shows at once and is sent to the
// backend; the backend's answer replaces what was shown, and a refusal puts the rows back and
// says why. Changes go one at a time, in order, so each carries the versions the one before left.
export const useAssignmentsStore = defineStore('assignments', () => {
  const authStore = useAuthStore()

  const statementId = ref<string | null>(null)
  const rows = ref<AssignedRow[]>([])
  const categories = ref<Category[]>([])
  // Participants in the order shares are split in: the remainder cents go to the first.
  const participantIds = ref<string[]>([])
  const version = ref(0)
  const statementStatus = ref('verified')
  const canUndo = ref(false)
  const canRedo = ref(false)
  const status = ref<LoadStatus>('idle')
  const error = ref<string | null>(null)
  const saveState = ref<SaveState>('idle')
  // Something the person should know: a change was put back, or rows were reloaded.
  const notice = ref<string | null>(null)
  const summary = ref<StatementSummary | null>(null)
  const summaryStatus = ref<LoadStatus>('idle')
  const summaryError = ref<string | null>(null)

  const scope = createSessionScope(() => authStore.user?.id ?? null, clear)
  let queue: Promise<unknown> = Promise.resolve()
  let pending = 0

  // Always the real count of the rows on screen. Card payments are not expenses, are never split
  // and so are not part of the count (the backend counts them the same way).
  const splittable = computed(() => rows.value.filter((r) => r.kind !== 'payment'))
  const progress = computed<Progress>(() => {
    const count = (s: string) => splittable.value.filter((r) => r.status === s).length
    const assigned = count('assigned')
    const suggested = count('suggested')
    const skipped = count('skipped')
    return {
      total: splittable.value.length,
      assigned,
      suggested,
      skipped,
      unassigned: splittable.value.length - assigned - suggested - skipped,
    }
  })

  const activeCategories = computed(() => categories.value.filter((c) => !c.archived))

  function clear() {
    scope.invalidate()
    statementId.value = null
    rows.value = []
    categories.value = []
    participantIds.value = []
    version.value = 0
    statementStatus.value = 'verified'
    canUndo.value = false
    canRedo.value = false
    status.value = 'idle'
    error.value = null
    saveState.value = 'idle'
    notice.value = null
    summary.value = null
    summaryStatus.value = 'idle'
    summaryError.value = null
    queue = Promise.resolve()
    pending = 0
  }

  async function load(id: string, participants: string[]) {
    const live = scope.begin('load')
    if (statementId.value !== id) {
      rows.value = []
      canUndo.value = canRedo.value = false
    }
    statementId.value = id
    participantIds.value = participants
    status.value = 'loading'
    error.value = null
    try {
      const [list, state, cats] = await Promise.all([
        assignmentService.rows(id),
        assignmentService.state(id),
        assignmentService.categories(true),
      ])
      if (!live()) return
      rows.value = list
      categories.value = cats
      version.value = state.version
      statementStatus.value = state.status
      canUndo.value = state.canUndo
      canRedo.value = state.canRedo
      status.value = 'ready'
    } catch (err) {
      if (!live()) return
      rows.value = []
      error.value = assignmentErrorMessage(err)
      status.value = 'error'
    }
  }

  // What each person owes for the statement, worked out by the backend.
  async function loadSummary(id: string) {
    const live = scope.begin('summary')
    summaryStatus.value = 'loading'
    summaryError.value = null
    try {
      const result = await assignmentService.summary(id)
      if (!live()) return
      summary.value = result
      summaryStatus.value = 'ready'
    } catch (err) {
      if (!live()) return
      summary.value = null
      summaryError.value = assignmentErrorMessage(err)
      summaryStatus.value = 'error'
    }
  }

  // Read the rows again after a change made somewhere else.
  async function reload() {
    if (statementId.value) await load(statementId.value, participantIds.value)
  }

  const byId = (id: number) => rows.value.find((r) => r.id === id)

  function replaceRows(changed: AssignedRow[]) {
    const index = new Map(changed.map((r) => [r.id, r]))
    rows.value = rows.value.map((r) => index.get(r.id) ?? r)
  }

  function apply(result: WriteResult) {
    replaceRows(result.rows)
    version.value = result.version
    statementStatus.value = result.status
    canUndo.value = result.canUndo
    canRedo.value = result.canRedo
  }

  // Who holds how many shares, shown at once; their amounts are the backend's to work out, so
  // they stay null until its answer replaces the row.
  function holdingsFor(allocation: Allocation): ShareHolding[] {
    const ids = participantIds.value
    let held: [string, number][]
    if ('combined' in allocation) held = ids.map((m) => [m, 1])
    else if ('member' in allocation) held = [[allocation.member, 1]]
    else
      held = ids.flatMap((m): [string, number][] => {
        const n = allocation.shares[m] ?? 0
        return n > 0 ? [[m, n]] : []
      })
    return held.map(([memberId, shares]) => ({ memberId, shares, amountCents: null }))
  }

  // What an allocation would give each holder of an amount, by the backend's split; null when no
  // statement is open. Nothing is saved.
  async function previewSplit(
    amountCents: number,
    allocation: Allocation,
  ): Promise<SplitPreview | null> {
    const id = statementId.value
    if (id === null) return null
    return assignmentService.previewSplit(id, amountCents, allocation)
  }

  // Show `predict` for the rows now, send `send`, then show what the backend says. A refusal
  // restores the rows (or reloads them if they changed somewhere else) and sets `notice`.
  function write(
    rowIds: number[],
    predict: ((row: AssignedRow) => AssignedRow) | null,
    send: (
      id: string,
      ctx: { version: number; rowVersions: Record<string, number> },
    ) => Promise<WriteResult>,
  ): Promise<boolean> {
    const id = statementId.value
    if (id === null) return Promise.resolve(false)
    const live = scope.begin()
    const before = rowIds.map(byId).filter((r): r is AssignedRow => r !== undefined)
    if (predict) replaceRows(before.map(predict))
    notice.value = null
    pending += 1
    saveState.value = 'saving'
    const run = async (): Promise<boolean> => {
      try {
        const rowVersions = Object.fromEntries(
          rowIds.map((r) => [String(r), byId(r)?.version ?? 0]),
        )
        const result = await send(id, { version: version.value, rowVersions })
        if (!live()) return false
        apply(result)
        pending -= 1
        if (pending === 0) saveState.value = 'saved'
        return true
      } catch (err) {
        if (!live()) return false
        pending -= 1
        if (pending === 0) saveState.value = 'error'
        replaceRows(before)
        notice.value = assignmentErrorMessage(err)
        if (err instanceof ApiError && isStaleCode(err.code)) await reload()
        return false
      }
    }
    const result = queue.then(run, run)
    queue = result
    return result
  }

  const rowsOf = (ids: number[]) => ids.map(byId).filter((r): r is AssignedRow => r !== undefined)

  function assign(rowIds: number[], allocation: Allocation, categoryId?: string | null) {
    return write(
      rowIds,
      (r) => ({
        ...r,
        status: 'assigned',
        suggestedBy: null,
        categoryId: categoryId === undefined ? r.categoryId : categoryId,
        shares: holdingsFor(allocation),
      }),
      (id, ctx) => assignmentService.assign(id, rowIds, allocation, ctx, categoryId),
    )
  }

  function skip(rowIds: number[]) {
    return write(
      rowIds,
      (r) => ({ ...r, status: 'skipped', suggestedBy: null, shares: [] }),
      (id, ctx) => assignmentService.skip(id, rowIds, ctx),
    )
  }

  function unskip(rowIds: number[]) {
    return write(
      rowIds,
      (r) => (r.status === 'skipped' ? { ...r, status: 'unassigned' } : r),
      (id, ctx) => assignmentService.unskip(id, rowIds, ctx),
    )
  }

  function setCategory(rowIds: number[], categoryId: string | null) {
    return write(
      rowIds,
      (r) => ({ ...r, categoryId }),
      (id, ctx) => assignmentService.setCategory(id, rowIds, categoryId, ctx),
    )
  }

  // Confirm suggestions: the given rows, or every suggested row.
  function acceptSuggestions(rowIds?: number[]) {
    const ids = rowIds ?? rows.value.filter((r) => r.status === 'suggested').map((r) => r.id)
    return write(
      ids,
      (r) => (r.status === 'suggested' ? { ...r, status: 'assigned', suggestedBy: null } : r),
      (id, ctx) => assignmentService.acceptSuggestions(id, ctx, rowIds),
    )
  }

  // Not optimistic: the backend decides what the undone state is.
  function suggest() {
    return write([], null, (id, ctx) => assignmentService.suggest(id, ctx))
  }
  function undo() {
    return write([], null, (id, ctx) => assignmentService.undo(id, ctx))
  }
  function redo() {
    return write([], null, (id, ctx) => assignmentService.redo(id, ctx))
  }

  // --- categories: simple writes, shown once the backend confirms ---------------------------

  async function categoryWrite<T>(action: () => Promise<T>): Promise<T> {
    const live = scope.begin()
    try {
      const result = await action()
      if (!live()) throw new Error('The account changed.')
      return result
    } catch (err) {
      if (err instanceof ApiError) throw new Error(assignmentErrorMessage(err))
      throw err
    }
  }

  async function loadCategories() {
    categories.value = await assignmentService.categories(true)
  }
  async function createCategory(name: string) {
    const created = await categoryWrite(() => assignmentService.createCategory(name))
    categories.value = [...categories.value, created]
    return created
  }
  async function updateCategory(id: string, changes: { name?: string; archived?: boolean }) {
    const updated = await categoryWrite(() => assignmentService.updateCategory(id, changes))
    categories.value = categories.value.map((c) => (c.id === id ? updated : c))
  }
  async function deleteCategory(id: string) {
    await categoryWrite(() => assignmentService.deleteCategory(id))
    categories.value = categories.value.filter((c) => c.id !== id)
  }

  return {
    statementId,
    rows,
    categories,
    activeCategories,
    participantIds,
    version,
    statementStatus,
    canUndo,
    canRedo,
    status,
    error,
    saveState,
    notice,
    summary,
    summaryStatus,
    summaryError,
    progress,
    load,
    loadSummary,
    reload,
    clear,
    rowsOf,
    assign,
    previewSplit,
    skip,
    unskip,
    setCategory,
    acceptSuggestions,
    suggest,
    undo,
    redo,
    loadCategories,
    createCategory,
    updateCategory,
    deleteCategory,
  }
})
