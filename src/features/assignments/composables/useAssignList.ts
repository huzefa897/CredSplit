import { computed, ref, type Ref } from 'vue'

import { filterRows } from '@/features/assignments/utils/filterRows'
import type { AssignedRow, RowFilters } from '@/features/assignments/types/assignment'

export const PAGE = 100

// The list view's state: filters, which rows are ticked and how many are drawn. It lives for as
// long as the assignment screen does, so switching between cards and list loses nothing.
export function useAssignList(rows: Ref<AssignedRow[]>) {
  const filters = ref<RowFilters>({})
  const selected = ref<Set<number>>(new Set())
  const limit = ref(PAGE)
  let anchor: number | null = null

  const filtered = computed(() => filterRows(rows.value, filters.value))
  // Card payments are listed but never split, so they are never ticked or counted as matching.
  const splittable = computed(() => filtered.value.filter((r) => r.kind !== 'payment'))
  const matchingCount = computed(() => splittable.value.length)
  const shown = computed(() => filtered.value.slice(0, limit.value))
  const hiddenCount = computed(() => Math.max(0, filtered.value.length - shown.value.length))
  // Only ticked rows that still exist and still match: a change that moves a row out of the
  // filter takes it out of the selection, so a bulk action never reaches rows nobody can see.
  const selectedIds = computed(() =>
    splittable.value.filter((r) => selected.value.has(r.id)).map((r) => r.id),
  )

  function setFilters(next: RowFilters) {
    filters.value = next
    limit.value = PAGE
  }

  function toggle(id: number, range = false) {
    const next = new Set(selected.value)
    if (range && anchor !== null) {
      const ids = splittable.value.map((r) => r.id)
      const a = ids.indexOf(anchor)
      const b = ids.indexOf(id)
      if (a !== -1 && b !== -1) {
        for (const between of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(between)
        selected.value = next
        return
      }
    }
    if (next.has(id)) next.delete(id)
    else next.add(id)
    anchor = id
    selected.value = next
  }

  // Every row that matches the filters, not only the ones drawn.
  function selectAllMatching() {
    selected.value = new Set(splittable.value.map((r) => r.id))
  }

  function clearSelection() {
    selected.value = new Set()
    anchor = null
  }

  const showMore = () => (limit.value += PAGE)

  return {
    filters,
    filtered,
    matchingCount,
    shown,
    hiddenCount,
    selected,
    selectedIds,
    setFilters,
    toggle,
    selectAllMatching,
    clearSelection,
    showMore,
  }
}
