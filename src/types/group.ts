// A group of people who share credit card expenses, and its members (GET /api/v1/groups/).
export interface Group {
  id: string
  name: string
  // IANA name, e.g. "Australia/Sydney": the group's own time zone.
  timeZone: string
  isArchived: boolean
  archivedAt: string | null
  activeMemberCount: number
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
