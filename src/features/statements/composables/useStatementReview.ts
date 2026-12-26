import { computed, onMounted, ref, watch, type Ref } from 'vue'

import { useAutoRetry } from '@/shared/composables/useAutoRetry'
import { useGroupsStore, type CardDefault } from '@/features/groups'
import { useMeStore } from '@/features/auth'
import { useStatementsStore } from '@/features/statements/stores/statements'
import { SharesHeld } from '@/features/statements/utils/statementErrors'
import type {
  NewRow,
  RowChanges,
  ShareHolder,
  ShareResolution,
  TransactionKind,
} from '@/features/statements/types/statement'
import { formatCents } from '@/shared/utils/money'

interface ReviewOptions {
  /** Close the open row editor / the add-row form once a write succeeds. */
  closeRowTable: () => void
  closeUnmatched: () => void
  /** Called after the statement is discarded (the view navigates away). */
  onDiscarded: (groupId: string) => unknown
}

/**
 * Everything the statement review screen does apart from drawing: loading the statement and
 * its group, the search and paging of its rows, the derived review state, and every write
 * (edit, confirm, reprocess, discard, PDF). The view only renders it and navigates.
 */
export function useStatementReview(id: Ref<string>, options: ReviewOptions) {
  const store = useStatementsStore()
  const groupsStore = useGroupsStore()
  const meStore = useMeStore()

  const statement = computed(() => (store.current?.id === id.value ? store.current : null))
  const inReview = computed(() => statement.value?.status === 'in_review')
  const isVerified = computed(
    () => !!statement.value && !inReview.value && statement.value.status !== 'finalised',
  )
  const members = computed(() => groupsStore.current?.members ?? [])
  const newCards = computed(() => groupsStore.cards.filter((c) => !c.confirmed))
  const pdfError = ref<string | null>(null)

  const busy = ref(false)
  // Errors of writes made in a form show in that form (which keeps what was typed); the rest at the top.
  const actionError = ref<string | null>(null)
  const formError = ref<string | null>(null)
  const confirmingDiscard = ref(false)
  const confirmingReprocess = ref(false)
  // Changing who shares an already-assigned statement; `resolving` is the decision it needs when
  // someone being removed owns transactions.
  const changingPeople = ref(false)
  const resolving = ref<{ ids: string[]; holders: ShareHolder[] } | null>(null)

  useAutoRetry(
    () => store.currentStatus,
    () => void store.loadStatement(id.value),
  )

  onMounted(() => {
    void meStore.load()
    void store.loadStatement(id.value)
  })

  watch(
    () => statement.value?.groupId,
    (groupId) => {
      if (!groupId) return
      if (groupsStore.current?.id !== groupId) void groupsStore.loadGroup(groupId)
      void groupsStore.loadCards(groupId)
    },
    { immediate: true },
  )

  // Cards are created when a statement is verified: a correction that verifies it adds some, so
  // the cards read while it was in review are out of date.
  watch(
    () => statement.value?.status,
    (status, previous) => {
      const groupId = statement.value?.groupId
      if (groupId && previous && status !== previous) void groupsStore.loadCards(groupId)
    },
  )

  watch(id, (next) => {
    actionError.value = null
    formError.value = null
    confirmingReprocess.value = false
    confirmingDiscard.value = false
    void store.loadStatement(next)
  })

  // A long statement is searched by description, kind or amount; the table shows what matches.
  const query = ref('')
  const shownRows = computed(() => {
    const q = query.value.trim().toLowerCase()
    if (!q) return store.rows
    return store.rows.filter(
      (r) =>
        r.description.toLowerCase().includes(q) ||
        r.kind.includes(q) ||
        formatCents(r.amountCents).toLowerCase().includes(q),
    )
  })

  // A long statement shows its first rows and the person opens more. In review every row stays
  // shown, so a failed one is never behind a button.
  const PAGE = 15
  const limit = ref(PAGE)
  const visibleRows = computed(() =>
    inReview.value ? shownRows.value : shownRows.value.slice(0, limit.value),
  )
  const hiddenCount = computed(() => shownRows.value.length - visibleRows.value.length)
  watch(query, () => (limit.value = PAGE))

  const kindRows = computed(() =>
    store.rows.filter((r) => statement.value?.kindReviewRowIds.includes(r.id)),
  )

  // Totals the parser couldn't read are typed in, but only while the check that needs them fails.
  const missingTotals = computed(() => {
    const check = statement.value?.checks.find((c) => c.name === 'declared_totals')
    if (!check || check.passed) return []
    return ['debits', 'interest', 'credits'].filter((k) => !(k in statement.value!.declaredTotals))
  })

  const failedCount = computed(() => statement.value?.checks.filter((c) => !c.passed).length ?? 0)

  async function run(action: () => Promise<void>, inForm = false) {
    busy.value = true
    actionError.value = null
    formError.value = null
    try {
      await action()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Something went wrong.'
      if (inForm) formError.value = message
      else actionError.value = message
    } finally {
      busy.value = false
    }
  }

  const editRow = (rowId: number, changes: RowChanges) =>
    run(async () => {
      await store.editRow(id.value, rowId, changes)
      options.closeRowTable()
    }, true)
  const removeRow = (rowId: number) =>
    run(async () => {
      await store.removeRow(id.value, rowId)
      options.closeRowTable()
    }, true)
  const addRow = (row: NewRow) =>
    run(async () => {
      await store.addRow(id.value, row)
      options.closeUnmatched()
    }, true)
  const confirmKinds = (rowIds: number[]) =>
    run(() => store.confirmKinds(id.value, rowIds).then(() => {}))
  const changeKind = (rowId: number, kind: TransactionKind) =>
    run(() => store.editRow(id.value, rowId, { kind }).then(() => {}))
  const saveTotals = (totals: Record<string, number>) =>
    run(() => store.setDeclaredTotals(id.value, totals).then(() => {}))
  const saveParticipants = (ids: string[], resolution?: ShareResolution) =>
    run(async () => {
      try {
        await store.setParticipants(id.value, ids, resolution)
        changingPeople.value = false
        resolving.value = null
      } catch (err) {
        if (!(err instanceof SharesHeld) || resolution) throw err
        resolving.value = { ids, holders: err.holders }
      }
    }, true)
  const resolveShares = (resolution: ShareResolution) =>
    resolving.value ? saveParticipants(resolving.value.ids, resolution) : Promise.resolve()
  const saveCard = (
    cardId: string,
    value: { default: CardDefault; defaultMemberId: string | null },
  ) =>
    run(() => groupsStore.updateCard(statement.value!.groupId, cardId, value).then(() => {}), true)

  // The PDF is fetched with the person's sign-in and shown from a temporary object URL: it is never a public link.
  async function viewPdf() {
    pdfError.value = null
    // Opened now, while the click still counts: a window opened after the fetch is blocked as a popup.
    const tab = window.open('', '_blank')
    if (tab) tab.opener = null
    try {
      const blob = await store.fetchPdf(id.value)
      const url = URL.createObjectURL(blob)
      if (tab) {
        tab.location.href = url
      } else {
        const link = document.createElement('a')
        link.href = url
        link.download = 'statement.pdf'
        link.click()
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (err) {
      tab?.close()
      pdfError.value = err instanceof Error ? err.message : 'The PDF could not be opened.'
    }
  }
  const reprocess = () =>
    run(async () => {
      try {
        await store.reprocess(id.value)
      } finally {
        confirmingReprocess.value = false
      }
    })

  function discard() {
    const groupId = statement.value!.groupId
    return run(async () => {
      try {
        await store.discard(id.value)
      } finally {
        confirmingDiscard.value = false
      }
      await options.onDiscarded(groupId)
    })
  }

  return {
    store,
    statement,
    inReview,
    isVerified,
    members,
    newCards,
    pdfError,
    busy,
    actionError,
    formError,
    confirmingDiscard,
    confirmingReprocess,
    query,
    PAGE,
    limit,
    shownRows,
    visibleRows,
    hiddenCount,
    kindRows,
    missingTotals,
    failedCount,
    editRow,
    removeRow,
    addRow,
    confirmKinds,
    changeKind,
    saveTotals,
    saveParticipants,
    resolveShares,
    changingPeople,
    resolving,
    saveCard,
    viewPdf,
    reprocess,
    discard,
  }
}
