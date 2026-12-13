// Dividing an amount by shares, the way the backend does (backend/assignments/split.py): integer
// cents, each holder's amount rounded down, the cents left over given one each to the first
// holders in participant order, the sign flowing through. Used only to preview a change before
// the backend confirms it; the backend's answer always replaces the preview.
export const MAX_TOTAL_SHARES = 100

export function splitCents(amountCents: number, shares: readonly number[]): number[] {
  if (!Number.isSafeInteger(amountCents)) throw new TypeError('Money is integer cents.')
  if (shares.length === 0 || shares.some((s) => !Number.isInteger(s) || s < 1)) {
    throw new RangeError('Shares are whole numbers of at least 1.')
  }
  const total = shares.reduce((sum, s) => sum + s, 0)
  if (total > MAX_TOTAL_SHARES) throw new RangeError(`At most ${MAX_TOTAL_SHARES} shares in all.`)
  const sign = amountCents < 0 ? -1 : 1
  const magnitude = Math.abs(amountCents)
  const parts = shares.map((s) => Math.floor((magnitude * s) / total))
  let leftover = magnitude - parts.reduce((sum, p) => sum + p, 0)
  for (let i = 0; leftover > 0; i++, leftover--) parts[i] = (parts[i] ?? 0) + 1
  return parts.map((p) => (p === 0 ? 0 : sign * p))
}
