import { computed, ref, type Ref } from 'vue'

import { useGroupsStore } from '@/features/groups'
import { useStatementsStore } from '@/features/statements'
import { useAssignmentsStore } from '@/features/assignments/stores/assignments'
import type { Allocation, AssignedRow } from '@/features/assignments/types/assignment'

export type Deck = 'todo' | 'skipped' | 'all'

// The assignment screen's logic: load the statement, its people and its transactions; keep the
// card in focus; turn a tap, key or swipe into a change. `AssignView` only draws it.
export function useAssignSession(id: Ref<string>) {
  const statements = useStatementsStore()
  const groups = useGroupsStore()
  const store = useAssignmentsStore()

  const loading = ref(true)
  const loadError = ref<string | null>(null)

  const statement = computed(() =>
    statements.current?.id === id.value ? statements.current : null,
  )

  // The statement's people in the order shares are split in.
  const participants = computed(() => {
    const members = groups.current?.members ?? []
    return (statement.value?.participantIds ?? []).map((memberId) => ({
      id: memberId,
      name: members.find((m) => m.id === memberId)?.name ?? 'Someone who left',
    }))
  })

  // The statement can be assigned once it is verified, has people and is not finalised.
  const blocked = computed<string | null>(() => {
    const s = statement.value
    if (!s) return null
    if (s.status === 'finalised') return 'This statement is finalised, so it can’t be changed.'
    if (s.status === 'in_review') return 'Verify this statement before assigning it.'
    if (s.participantIds.length === 0) return 'Choose who shares this statement first.'
    return null
  })

  async function load() {
    loading.value = true
    loadError.value = null
    await statements.loadStatement(id.value)
    const s = statement.value
    if (!s) {
      loadError.value = statements.currentError ?? 'This statement could not be loaded.'
      loading.value = false
      return
    }
    await groups.loadGroup(s.groupId)
    if (groups.currentStatus === 'error') {
      loadError.value = groups.currentError ?? 'The group could not be loaded.'
      loading.value = false
      return
    }
    await store.load(id.value, s.participantIds)
    if (store.status === 'error') loadError.value = store.error
    loading.value = false
    // Card defaults may have been answered after the people were chosen: on first opening a
    // statement nobody has started on, suggest again (suggestions never count until accepted).
    if (store.status === 'ready' && store.statementStatus === 'verified' && !blocked.value) {
      await store.suggest()
    }
  }

  // --- the card in focus -------------------------------------------------------------------

  const deckKind = ref<Deck>('todo')
  const deck = computed<AssignedRow[]>(() =>
    store.rows.filter((r) =>
      r.kind === 'payment'
        ? false // card payments are never split, so they are never a card
        : deckKind.value === 'all'
          ? true
          : deckKind.value === 'skipped'
            ? r.status === 'skipped'
            : r.status === 'unassigned' || r.status === 'suggested',
    ),
  )

  const currentId = ref<number | null>(null)
  let lastIndex = 0

  const index = computed(() => {
    const at = deck.value.findIndex((r) => r.id === currentId.value)
    return at === -1 ? Math.min(lastIndex, deck.value.length - 1) : at
  })
  const current = computed<AssignedRow | null>(() => deck.value[index.value] ?? null)

  function show(at: number) {
    const row = deck.value[at]
    if (!row) return
    currentId.value = row.id
    lastIndex = at
  }
  const next = () => show(Math.min(index.value + 1, deck.value.length - 1))
  const previous = () => show(Math.max(index.value - 1, 0))

  // Switching decks keeps the card in focus when it belongs to the new one; otherwise the next
  // card after it (in the statement's order) that does, else the first.
  function setDeck(kind: Deck) {
    const keep = current.value
    deckKind.value = kind
    currentId.value = null
    lastIndex = 0
    if (!keep) return
    const from = store.rows.findIndex((r) => r.id === keep.id)
    const inDeck = new Set(deck.value.map((r) => r.id))
    const target = store.rows.slice(from).find((r) => inDeck.has(r.id))
    if (target) show(deck.value.findIndex((r) => r.id === target.id))
  }

  // After a change the card leaves a "to do" or "skipped" deck, so the next one slides in; in
  // the "all" deck the same card stays and the next key press moves on.
  function afterChange() {
    if (deckKind.value === 'all') next()
    else lastIndex = Math.max(0, Math.min(index.value, deck.value.length - 1))
  }

  const refundOf = computed(() => {
    const candidate = current.value?.refundCandidateId
    return candidate ? (store.rows.find((r) => r.id === candidate) ?? null) : null
  })

  // --- actions on the card ------------------------------------------------------------------

  function assign(allocation: Allocation, categoryId?: string | null) {
    const row = current.value
    if (!row || blocked.value) return
    const rowId = row.id
    const at = index.value
    void store.assign([rowId], allocation, categoryId)
    // The row is assigned already (the change shows at once): move on from where it was.
    if (deckKind.value === 'all') show(Math.min(at + 1, deck.value.length - 1))
    else lastIndex = Math.min(at, Math.max(deck.value.length - 1, 0))
    currentId.value = null
  }

  function assignToParticipant(position: number) {
    const person = participants.value[position]
    if (person) assign({ member: person.id })
  }

  function assignCombined() {
    if (participants.value.length > 1) assign({ combined: true })
  }

  function skip() {
    const row = current.value
    if (!row || blocked.value || row.status === 'skipped') return
    const at = index.value
    void store.skip([row.id])
    if (deckKind.value === 'all') show(Math.min(at + 1, deck.value.length - 1))
    else currentId.value = null
  }

  function unskip() {
    const row = current.value
    if (!row || blocked.value) return
    void store.unskip([row.id])
    currentId.value = null
    afterChange()
  }

  function accept() {
    const row = current.value
    if (!row || blocked.value || row.status !== 'suggested') return
    const at = index.value
    void store.acceptSuggestions([row.id])
    if (deckKind.value === 'all') show(Math.min(at + 1, deck.value.length - 1))
    else currentId.value = null
  }

  function setCategory(categoryId: string | null) {
    const row = current.value
    if (!row || blocked.value) return
    void store.setCategory([row.id], categoryId)
  }

  const acceptAll = () => store.acceptSuggestions()
  const refreshSuggestions = () => store.suggest()

  return {
    store,
    statement,
    participants,
    blocked,
    loading,
    loadError,
    load,
    deckKind,
    deck,
    current,
    index,
    refundOf,
    setDeck,
    next,
    previous,
    assign,
    assignToParticipant,
    assignCombined,
    skip,
    unskip,
    accept,
    setCategory,
    acceptAll,
    refreshSuggestions,
  }
}
