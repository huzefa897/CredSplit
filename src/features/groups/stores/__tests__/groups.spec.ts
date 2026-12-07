import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/services/apiError'
import { groupService } from '@/features/groups/services/group.service'
import { groupErrorMessage, useGroupsStore } from '@/features/groups/stores/groups'
import { useAuthStore } from '@/features/auth/stores/auth'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService, testCard, testGroup, testGroupDetail } from '@/test/mocks/groupService'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))

beforeEach(() => {
  setActivePinia(createPinia())
  resetAuthService()
  resetGroupService()
})

describe('groups store', () => {
  it('loads the active groups', async () => {
    const store = useGroupsStore()
    await store.loadGroups()

    expect(store.groupsStatus).toBe('ready')
    expect(store.groups).toEqual([testGroup])
  })

  it('shows a failed load as an error, never an empty list', async () => {
    vi.mocked(groupService.list).mockRejectedValueOnce(new ApiError('network'))
    const store = useGroupsStore()
    await store.loadGroups()

    expect(store.groupsStatus).toBe('error')
    expect(store.groupsError).toContain("Couldn't reach the server")

    await store.loadGroups()
    expect(store.groupsStatus).toBe('ready')
    expect(store.groupsError).toBeNull()
  })

  it('keeps the group asked for last when an earlier load answers late', async () => {
    let answerFirst: (detail: typeof testGroupDetail) => void = () => {}
    vi.mocked(groupService.get)
      .mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce({ ...testGroupDetail, id: 'b' })
    const store = useGroupsStore()

    const first = store.loadGroup('a')
    await store.loadGroup('b')
    answerFirst({ ...testGroupDetail, id: 'a' })
    await first

    expect(store.current?.id).toBe('b')
    expect(store.currentStatus).toBe('ready')
  })

  it('loads archived groups separately', async () => {
    vi.mocked(groupService.list).mockResolvedValueOnce([{ ...testGroup, isArchived: true }])
    const store = useGroupsStore()
    await store.loadArchived()

    expect(vi.mocked(groupService.list)).toHaveBeenCalledWith(true)
    expect(store.archived).toHaveLength(1)
    expect(store.groups).toEqual([])
  })

  it('loads one group with its members', async () => {
    const store = useGroupsStore()
    await store.loadGroup('g-1')

    expect(store.current).toEqual(testGroupDetail)
    expect(store.currentStatus).toBe('ready')
  })

  it("never shows another group's members while one loads", async () => {
    const store = useGroupsStore()
    await store.loadGroup('g-1')
    vi.mocked(groupService.get).mockReturnValueOnce(new Promise(() => {}))
    void store.loadGroup('g-2')

    expect(store.current).toBeNull()
    expect(store.currentStatus).toBe('loading')
  })

  it('changes state only after the backend confirms a create', async () => {
    const store = useGroupsStore()
    vi.mocked(groupService.create).mockRejectedValueOnce(
      new ApiError('invalid-request', 'bad', null, {
        name: 'You already have a group with this name.',
      }),
    )

    await expect(store.createGroup({ name: 'Flat 12', timeZone: 'UTC' })).rejects.toThrow(
      'You already have a group with this name.',
    )
    expect(store.groups).toEqual([])
    expect(store.current).toBeNull()

    await store.createGroup({ name: 'Flat 12', timeZone: 'UTC' })
    expect(store.groups.map((g) => g.id)).toEqual(['g-1'])
    expect(store.current?.id).toBe('g-1')
  })

  it('moves a group between the active and archived lists', async () => {
    const store = useGroupsStore()
    await store.loadGroups()
    await store.loadGroup('g-1')
    await store.archiveGroup('g-1')

    expect(store.groups).toEqual([])
    expect(store.archived.map((g) => g.id)).toEqual(['g-1'])
    expect(store.current?.isArchived).toBe(true)

    await store.restoreGroup('g-1')
    expect(store.groups.map((g) => g.id)).toEqual(['g-1'])
    expect(store.archived).toEqual([])
  })

  it('refetches the group after a member write', async () => {
    const store = useGroupsStore()
    await store.loadGroup('g-1')
    vi.mocked(groupService.get).mockClear()

    await store.addMember('g-1', 'Alex')
    await store.renameMember('g-1', 'm-alex', 'Alexander')
    await store.setMemberActive('g-1', 'm-alex', false)
    await store.deleteMember('g-1', 'm-alex')

    expect(groupService.addMember).toHaveBeenCalledWith('g-1', { name: 'Alex' })
    expect(groupService.updateMember).toHaveBeenCalledWith('g-1', 'm-alex', { name: 'Alexander' })
    expect(groupService.updateMember).toHaveBeenCalledWith('g-1', 'm-alex', { isActive: false })
    expect(groupService.deleteMember).toHaveBeenCalledWith('g-1', 'm-alex')
    expect(groupService.get).toHaveBeenCalledTimes(4)
  })

  it('does not refetch when a member write is refused', async () => {
    const store = useGroupsStore()
    vi.mocked(groupService.updateMember).mockRejectedValueOnce(
      new ApiError('conflict', 'no', 'owner_member'),
    )

    await expect(store.setMemberActive('g-1', 'm-owner', false)).rejects.toThrow(
      "The owner's member can't be deactivated or deleted.",
    )
    expect(groupService.get).not.toHaveBeenCalled()
  })

  it("drops the previous person's groups when the account changes", async () => {
    signInAs()
    await useAuthStore().init()
    const store = useGroupsStore()
    await store.loadGroups()
    await store.loadGroup('g-1')

    signInAs({ id: 'someone-else', email: 'else@example.com' })
    await useAuthStore().logout()

    expect(store.groups).toEqual([])
    expect(store.current).toBeNull()
    expect(store.groupsStatus).toBe('idle')
  })

  it('keeps the group on screen when a write to another group answers late', async () => {
    let answer: (detail: typeof testGroupDetail) => void = () => {}
    vi.mocked(groupService.archive).mockReturnValueOnce(new Promise((r) => (answer = r)))
    vi.mocked(groupService.get).mockResolvedValueOnce({ ...testGroupDetail, id: 'b' })
    const store = useGroupsStore()

    const archiving = store.archiveGroup('a')
    await store.loadGroup('b')
    answer({ ...testGroupDetail, id: 'a', isArchived: true })
    await archiving

    expect(store.current?.id).toBe('b')
  })

  it('ignores a write that answers after the account changed', async () => {
    signInAs()
    await useAuthStore().init()
    const store = useGroupsStore()
    let answer: (detail: typeof testGroupDetail) => void = () => {}
    vi.mocked(groupService.create).mockReturnValueOnce(new Promise((r) => (answer = r)))
    const creating = store.createGroup({ name: 'Flat 12', timeZone: 'UTC' })

    await useAuthStore().logout()
    answer(testGroupDetail)
    await creating.catch(() => undefined)

    expect(store.groups).toEqual([])
    expect(store.current).toBeNull()
  })

  it('ignores a response that arrives after the account changed', async () => {
    signInAs()
    await useAuthStore().init()
    const store = useGroupsStore()
    let resolve: (value: (typeof testGroup)[]) => void = () => {}
    vi.mocked(groupService.list).mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const pending = store.loadGroups()

    await useAuthStore().logout()
    resolve([testGroup])
    await pending

    expect(store.groups).toEqual([])
  })
})

describe('groupErrorMessage', () => {
  it.each([
    ['group_archived', 'archived'],
    ['name_taken', 'already has this name'],
    ['last_active_member', 'at least one active member'],
    ['member_in_use', 'part of a statement'],
  ])('explains the %s conflict', (code, text) => {
    expect(groupErrorMessage(new ApiError('conflict', 'x', code))).toContain(text)
  })

  it('falls back to the shared wording for other failures', () => {
    expect(groupErrorMessage(new ApiError('network'))).toContain("Couldn't reach the server")
    expect(groupErrorMessage(new Error('boom'))).toBe('Something went wrong. Please try again.')
  })
})

describe('cards', () => {
  it('loads the cards of a group', async () => {
    const store = useGroupsStore()
    await store.loadCards('g-1')
    expect(store.cardsStatus).toBe('ready')
    expect(store.cards).toEqual([testCard])
  })

  it('shows a failed load as an error, never an empty list', async () => {
    vi.mocked(groupService.listCards).mockRejectedValueOnce(new ApiError('network'))
    const store = useGroupsStore()
    await store.loadCards('g-1')
    expect(store.cardsStatus).toBe('error')
    expect(store.cardsError).toContain("Couldn't reach the server")
  })

  it('changes a card from what the backend answers', async () => {
    const store = useGroupsStore()
    await store.loadCards('g-1')
    const answered = { ...testCard, default: 'combined' as const, confirmed: true }
    vi.mocked(groupService.updateCard).mockResolvedValueOnce(answered)

    await store.updateCard('g-1', 'c-1', { default: 'combined' })

    expect(groupService.updateCard).toHaveBeenCalledWith('g-1', 'c-1', { default: 'combined' })
    expect(store.cards).toEqual([answered])
  })

  it('leaves a card alone and says why when the change is refused', async () => {
    vi.mocked(groupService.updateCard).mockRejectedValueOnce(
      new ApiError('conflict', '409', 'group_archived'),
    )
    const store = useGroupsStore()
    await store.loadCards('g-1')
    await expect(store.updateCard('g-1', 'c-1', { default: 'ask' })).rejects.toThrow('archived')
    expect(store.cards).toEqual([testCard])
  })

  it('does not show one group’s cards under another while they load', async () => {
    const store = useGroupsStore()
    await store.loadCards('g-1')
    vi.mocked(groupService.listCards).mockReturnValueOnce(new Promise(() => {}))
    void store.loadCards('g-2')
    expect(store.cards).toEqual([])
  })
})
