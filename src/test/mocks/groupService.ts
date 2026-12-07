import { vi } from 'vitest'

import type { Group, GroupCard, GroupDetail, Member } from '@/features/groups/types/group'

// A fake groupService. Use it with
//   vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))
// and call resetGroupService() in beforeEach.

export const testOwnerMember: Member = {
  id: 'm-owner',
  name: 'Test Person',
  isActive: true,
  isOwner: true,
  createdAt: '2026-12-01T00:00:00Z',
}

export const testMember: Member = {
  id: 'm-alex',
  name: 'Alex',
  isActive: true,
  isOwner: false,
  createdAt: '2026-12-01T00:00:00Z',
}

export const testGroup: Group = {
  id: 'g-1',
  name: 'Flat 12',
  timeZone: 'Australia/Sydney',
  isArchived: false,
  archivedAt: null,
  activeMemberCount: 2,
  accountLast4: null,
  createdAt: '2026-12-01T00:00:00Z',
}

export const testGroupDetail: GroupDetail = {
  ...testGroup,
  members: [testOwnerMember, testMember],
}

export const testCard: GroupCard = {
  id: 'c-1',
  last4: '9001',
  label: '',
  default: 'ask',
  defaultMemberId: null,
  confirmed: false,
}

export const groupService = {
  list: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
  addMember: vi.fn(),
  updateMember: vi.fn(),
  deleteMember: vi.fn(),
  listCards: vi.fn(),
  updateCard: vi.fn(),
}

export function resetGroupService() {
  groupService.list.mockReset().mockResolvedValue([testGroup])
  groupService.get.mockReset().mockResolvedValue(testGroupDetail)
  groupService.create.mockReset().mockResolvedValue(testGroupDetail)
  groupService.update.mockReset().mockResolvedValue(testGroupDetail)
  groupService.archive
    .mockReset()
    .mockResolvedValue({ ...testGroupDetail, isArchived: true, archivedAt: '2026-12-06T00:00:00Z' })
  groupService.restore.mockReset().mockResolvedValue(testGroupDetail)
  groupService.addMember.mockReset().mockResolvedValue(testMember)
  groupService.updateMember.mockReset().mockResolvedValue(testMember)
  groupService.deleteMember.mockReset().mockResolvedValue(undefined)
  groupService.listCards.mockReset().mockResolvedValue([testCard])
  groupService.updateCard.mockReset().mockResolvedValue({ ...testCard, confirmed: true })
}

resetGroupService()
