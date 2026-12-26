import { formatCents } from '@/shared/utils/money'
import type { AssignedRow } from '@/features/assignments/types/assignment'

// "Alex" for one holder with a single share, "Combined" when everyone has one share each,
// otherwise each holder with their shares and their part of the amount.
export function describeOwners(
  row: Pick<AssignedRow, 'shares'>,
  names: Record<string, string>,
  participantCount: number,
): string {
  const { shares } = row
  if (shares.length === 0) return ''
  const nameOf = (id: string) => names[id] ?? 'Someone who left'
  const only = shares[0]
  if (shares.length === 1 && only && only.shares === 1) return nameOf(only.memberId)
  if (
    participantCount > 1 &&
    shares.length === participantCount &&
    shares.every((s) => s.shares === 1)
  ) {
    return 'Combined'
  }
  return shares
    .map(
      (s) =>
        `${nameOf(s.memberId)} ${s.shares} ${s.shares === 1 ? 'share' : 'shares'}${s.amountCents === null ? '' : ` (${formatCents(s.amountCents)})`}`,
    )
    .join(', ')
}
