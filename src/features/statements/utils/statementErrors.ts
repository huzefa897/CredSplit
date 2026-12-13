import { ApiError, apiErrorMessage } from '@/shared/services/apiError'
import type { ShareHolder } from '@/features/statements/types/statement'

// What a refused upload or write means to a person, by the backend's code.
const MESSAGES: Record<string, string> = {
  not_pdf: "This isn't a PDF file.",
  too_large: 'This file is larger than 10 MB.',
  too_many_pages: 'This PDF has more than 30 pages.',
  encrypted: 'This PDF is password protected. Remove the password and upload it again.',
  no_text_layer: "This PDF is a scan or an image, which can't be read yet.",
  unsupported_format: "This bank's statements aren't supported yet.",
  duplicate_file: 'You have already uploaded this exact file.',
  same_period: 'There is already a statement for this account and period.',
  account_changed: 'This statement is for a different account than the group uses.',
  group_archived: 'This group is archived. Restore it to change it.',
  stale: 'This statement was changed somewhere else, so it has been reloaded. Try again.',
  statement_locked: "This statement is verified, so its rows can't change.",
  statement_finalised: 'This statement is finalised and cannot change.',
  statement_not_verified: 'Verify the statement before choosing who shares it.',
  members_hold_shares: 'Some transactions are assigned to people you are removing.',
  total_already_read: 'This total was read from the PDF, so it cannot be typed in.',
}

// Removing people who hold shares needs a decision first: carries who, and on how many rows.
export class SharesHeld extends Error {
  constructor(
    message: string,
    readonly holders: ShareHolder[],
  ) {
    super(message)
    this.name = 'SharesHeld'
  }
}

export function toSharesHeld(error: unknown): SharesHeld | null {
  if (!(error instanceof ApiError) || error.code !== 'members_hold_shares') return null
  const raw = error.details.holders
  const holders = Array.isArray(raw)
    ? raw.flatMap((h): ShareHolder[] =>
        typeof h === 'object' &&
        h !== null &&
        'memberId' in h &&
        typeof h.memberId === 'string' &&
        'rows' in h &&
        typeof h.rows === 'number'
          ? [{ memberId: h.memberId, rows: h.rows }]
          : [],
      )
    : []
  return new SharesHeld(statementErrorMessage(error), holders)
}

export function statementErrorMessage(error: unknown): string {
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
  }
  return apiErrorMessage(error)
}

// A refused upload, with what the screen needs to offer the next step: the existing statement
// to open (`statementId`), whether it can be replaced, or the account to switch to.
export class UploadRefused extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    readonly statementId: string | null = null,
    readonly canReplace = false,
    readonly currentAccount: string | null = null,
    readonly newAccount: string | null = null,
  ) {
    super(message)
    this.name = 'UploadRefused'
  }
}

export function toUploadRefused(error: unknown): UploadRefused {
  const details = error instanceof ApiError ? error.details : {}
  const text = (key: string) => (typeof details[key] === 'string' ? details[key] : null)
  return new UploadRefused(
    statementErrorMessage(error),
    error instanceof ApiError ? error.code : null,
    text('statementId'),
    details.canReplace === true,
    text('current'),
    text('new'),
  )
}
