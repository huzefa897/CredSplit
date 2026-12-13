import type { AssignedRow, AssignStatus, RowFilters } from '@/features/assignments/types/assignment'

// The list view's filters (FR2) over the rows already loaded. `category: 'none'` is rows with no
// category. Amounts are signed cents, like the rows; text matches the description, ignoring case.
export function filterRows(rows: AssignedRow[], filters: RowFilters): AssignedRow[] {
  const statuses: readonly AssignStatus[] = filters.status ?? []
  const q = filters.q?.trim().toLowerCase()
  return rows.filter((r) => {
    if (statuses.length && !statuses.includes(r.status)) return false
    if (filters.card && r.cardLast4 !== filters.card) return false
    if (filters.category === 'none' && r.categoryId !== null) return false
    if (filters.category && filters.category !== 'none' && r.categoryId !== filters.category)
      return false
    if (filters.minAmountCents !== undefined && r.amountCents < filters.minAmountCents) return false
    if (filters.maxAmountCents !== undefined && r.amountCents > filters.maxAmountCents) return false
    if (q && !r.description.toLowerCase().includes(q)) return false
    if (filters.from && r.date < filters.from) return false
    if (filters.to && r.date > filters.to) return false
    return true
  })
}

export function hasFilters(filters: RowFilters): boolean {
  return Object.values(filters).some((v) =>
    Array.isArray(v) ? v.length > 0 : v !== undefined && v !== '',
  )
}
