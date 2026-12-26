import { ApiError, apiErrorMessage } from '@/shared/services/apiError'

// What a refused assignment write means to a person, by the backend's code.
const MESSAGES: Record<string, string> = {
  stale: 'This statement was changed somewhere else, so it has been reloaded. Try again.',
  stale_rows:
    'Some transactions were changed somewhere else, so they have been reloaded. Try again.',
  stale_undo: "Those transactions changed since, so this can't be undone safely.",
  nothing_to_undo: 'There is nothing to undo.',
  nothing_to_redo: 'There is nothing to redo.',
  no_participants: 'Choose who shares this statement first.',
  statement_not_verified: 'Verify the statement before assigning it.',
  statement_finalised: 'This statement is finalised and cannot change.',
  group_archived: 'This group is archived. Restore it to change it.',
  category_in_use: 'This category is in use. Archive it instead.',
}

// A change made somewhere else: reload what is on screen, then say so.
export function isStaleCode(code: string | null): boolean {
  return code === 'stale' || code === 'stale_rows'
}

export function assignmentErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.kind === 'conflict' || error.kind === 'invalid-request') {
      const message = error.code ? MESSAGES[error.code] : undefined
      if (message) return message
    }
    if (error.kind === 'invalid-request') {
      const first = Object.values(error.fieldErrors)[0]
      if (first) return first
    }
    if (error.kind === 'not-found') return 'This statement no longer exists.'
    if (error.kind === 'network')
      return "Couldn't reach the server, so that change was not saved. Check your connection."
  }
  return apiErrorMessage(error)
}
