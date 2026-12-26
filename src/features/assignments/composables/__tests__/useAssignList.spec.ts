import { ref } from 'vue'
import { describe, expect, it } from 'vitest'

import { PAGE, useAssignList } from '@/features/assignments/composables/useAssignList'
import type { AssignedRow } from '@/features/assignments/types/assignment'
import { testAssignedRows } from '@/test/mocks/assignmentService'

const many = (n: number): AssignedRow[] =>
  Array.from({ length: n }, (_, i) => ({ ...testAssignedRows[0]!, id: i + 1, position: i }))

describe('useAssignList', () => {
  it('draws a page at a time and shows the rest on request', () => {
    const list = useAssignList(ref(many(250)))
    expect(list.shown.value).toHaveLength(PAGE)
    expect(list.hiddenCount.value).toBe(150)
    list.showMore()
    expect(list.shown.value).toHaveLength(2 * PAGE)
  })

  it('goes back to the first page when the filters change', () => {
    const list = useAssignList(ref(many(250)))
    list.showMore()
    list.setFilters({ q: 'shop' })
    expect(list.shown.value).toHaveLength(PAGE)
  })

  it('toggles rows and selects a range with shift', () => {
    const list = useAssignList(ref(many(10)))
    list.toggle(2)
    list.toggle(5, true)
    expect(list.selectedIds.value).toEqual([2, 3, 4, 5])
    list.toggle(3)
    expect(list.selectedIds.value).toEqual([2, 4, 5])
  })

  it('selects every row that matches the filters, not just the drawn ones', () => {
    const list = useAssignList(ref(many(250)))
    list.selectAllMatching()
    expect(list.selectedIds.value).toHaveLength(250)
    list.clearSelection()
    expect(list.selectedIds.value).toEqual([])
  })

  it('drops from the selection rows that no longer match the filters', () => {
    const rows = ref(many(4))
    const list = useAssignList(rows)
    list.selectAllMatching()
    list.setFilters({ status: ['unassigned'] })
    rows.value = rows.value.map((r) => (r.id === 1 ? { ...r, status: 'assigned' } : r))
    expect(list.selectedIds.value).toEqual([2, 3, 4])
  })

  it('never ticks or counts a card payment, even with Select all', () => {
    const rows = many(3)
    rows[1] = { ...rows[1]!, kind: 'payment' }
    const list = useAssignList(ref(rows))
    list.selectAllMatching()
    expect(list.selectedIds.value).toEqual([1, 3])
    expect(list.matchingCount.value).toBe(2)
    expect(list.filtered.value).toHaveLength(3) // still listed
  })
})
