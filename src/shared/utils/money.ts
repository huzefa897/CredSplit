// Money is whole cents everywhere (never a float). Signed: positive adds to the amount owed.

// 123456 -> "$1,234.56", -500 -> "-$5.00".
export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  const dollars = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, '0')}`
}

// What a person types ("12.5", "$1,234.50", "-5", "12.50 CR") as cents, or null if it isn't an
// amount with at most two decimals. A trailing CR means a credit (negative). Never rounds.
export function parseCents(text: string): number | null {
  const match = /^\s*(-)?\s*\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(CR)?\s*$/i.exec(text)
  if (!match) return null
  const [, minus, whole, fraction = '', credit] = match
  const cents = Number(whole!.replace(/,/g, '')) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents)) return null
  return minus || credit ? -cents : cents
}

// Cents as a person edits them: "-500.00" (no symbol or separators, so it parses back as is).
export function centsToInput(cents: number): string {
  const abs = Math.abs(cents)
  return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}
