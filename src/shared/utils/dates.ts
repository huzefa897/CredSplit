// A date with no time or zone (the statement's own: "2025-12-04"), shown as "4 Dec 2025". Read
// from its parts, so no time zone can move it to another day.
export function formatDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) return iso
  const [, year, month, day] = match
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))).toLocaleDateString(
    'en-AU',
    { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' },
  )
}

// A moment (an ISO timestamp), shown in the person's own time zone.
export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })
}

// A day heading for a list grouped by day: "Tue 11 Aug". Read from the date's own parts.
export function formatDayHeading(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) return iso
  const [, year, month, day] = match
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))).toLocaleDateString(
    'en-AU',
    { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' },
  )
}
