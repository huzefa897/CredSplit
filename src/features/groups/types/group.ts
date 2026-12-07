// A group of people who share credit card expenses, and its members (GET /api/v1/groups/).
export interface Group {
  id: string
  name: string
  // IANA name, e.g. "Australia/Sydney": the group's own time zone.
  timeZone: string
  isArchived: boolean
  archivedAt: string | null
  activeMemberCount: number
  // The one account (last four digits) its statements are for; null until the first statement is verified.
  accountLast4: string | null
  createdAt: string
}

export interface Member {
  id: string
  name: string
  // Inactive members aren't pre-selected for new statements; their past shares stay.
  isActive: boolean
  // The group owner's own member: it can be renamed but not deactivated or deleted.
  isOwner: boolean
  createdAt: string
}

export interface GroupDetail extends Group {
  members: Member[]
}

// What a card (the last four digits on a statement row) is usually for. A default only suggests:
// it counts as an assignment once a person confirms it (phase 04).
export type CardDefault = 'combined' | 'member' | 'ask'

export interface GroupCard {
  id: string
  last4: string
  label: string
  default: CardDefault
  // Set exactly when `default` is 'member'.
  defaultMemberId: string | null
  // False until a person has answered what the card is for (skipping answers "ask").
  confirmed: boolean
}
