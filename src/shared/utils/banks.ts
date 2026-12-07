// The banks a statement can come from. Only ANZ's layout is read today; the others show as
// "coming soon" so people can see what is planned.
export interface Bank {
  id: string
  name: string
  available: boolean
}

export const BANKS: readonly Bank[] = [
  { id: 'anz', name: 'ANZ', available: true },
  { id: 'commbank', name: 'Commonwealth Bank', available: false },
  { id: 'westpac', name: 'Westpac', available: false },
  { id: 'nab', name: 'NAB', available: false },
]

// The bank a screen was opened for, or null when it is unknown or not readable yet.
export function bankById(id: unknown): Bank | null {
  const bank = BANKS.find((b) => b.id === id)
  return bank?.available ? bank : null
}
