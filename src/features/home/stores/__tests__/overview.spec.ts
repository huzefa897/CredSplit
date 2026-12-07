import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/services/apiError'
import { groupService } from '@/features/groups/services/group.service'
import { statementService } from '@/features/statements/services/statement.service'
import { useAuthStore } from '@/features/auth/stores/auth'
import { useOverviewStore } from '@/features/home/stores/overview'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService, testGroup } from '@/test/mocks/groupService'
import { resetStatementService, testStatement } from '@/test/mocks/statementService'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))
vi.mock(
  '@/features/statements/services/statement.service',
  () => import('@/test/mocks/statementService'),
)

const second = { ...testGroup, id: 'g-2', name: 'Holiday house' }
const inReview = {
  ...testStatement,
  id: 's-2',
  groupId: 'g-2',
  status: 'in_review' as const,
  createdAt: '2026-12-07T00:00:00Z',
}

beforeEach(() => {
  setActivePinia(createPinia())
  resetAuthService()
  resetGroupService()
  resetStatementService()
})

describe('overview store', () => {
  it('gathers every active group’s statements, newest first, each with its group’s name', async () => {
    vi.mocked(groupService.list).mockResolvedValue([testGroup, second])
    vi.mocked(statementService.list).mockImplementation(async (groupId: string) =>
      groupId === 'g-1' ? [testStatement] : [inReview],
    )
    const store = useOverviewStore()
    await store.load()

    expect(groupService.list).toHaveBeenCalledWith(false)
    expect(store.status).toBe('ready')
    expect(store.entries.map((e) => [e.statement.id, e.groupName])).toEqual([
      ['s-2', 'Holiday house'],
      ['s-1', 'Flat 12'],
    ])
    expect(store.groups).toHaveLength(2)
  })

  it('lists the statements that need attention (in review) on their own', async () => {
    vi.mocked(groupService.list).mockResolvedValue([testGroup, second])
    vi.mocked(statementService.list).mockImplementation(async (groupId: string) =>
      groupId === 'g-1' ? [testStatement] : [inReview],
    )
    const store = useOverviewStore()
    await store.load()

    expect(store.needsAttention.map((e) => e.statement.id)).toEqual(['s-2'])
  })

  it('lists verified and assigning statements as ready to assign, never finalised ones', async () => {
    vi.mocked(groupService.list).mockResolvedValue([testGroup])
    vi.mocked(statementService.list).mockResolvedValue([
      testStatement,
      { ...testStatement, id: 's-2', status: 'assigning' },
      { ...testStatement, id: 's-3', status: 'finalised' },
      { ...testStatement, id: 's-4', status: 'in_review' },
    ])
    const store = useOverviewStore()
    await store.load()

    expect(store.toAssign.map((e) => e.statement.id).sort()).toEqual(['s-1', 's-2'])
  })

  it('is ready and empty for a person with no groups', async () => {
    vi.mocked(groupService.list).mockResolvedValue([])
    const store = useOverviewStore()
    await store.load()

    expect(store.status).toBe('ready')
    expect(store.entries).toEqual([])
    expect(statementService.list).not.toHaveBeenCalled()
  })

  it('shows a failed load as an error, never as an empty list, and recovers on retry', async () => {
    vi.mocked(statementService.list).mockRejectedValueOnce(new ApiError('network'))
    const store = useOverviewStore()
    await store.load()

    expect(store.status).toBe('error')
    expect(store.error).toContain("Couldn't reach the server")
    expect(store.entries).toEqual([])

    await store.load()
    expect(store.status).toBe('ready')
    expect(store.error).toBeNull()
    expect(store.entries).toHaveLength(1)
  })

  it('drops the previous person’s statements when the account changes', async () => {
    signInAs()
    await useAuthStore().init()
    const store = useOverviewStore()
    await store.load()
    expect(store.entries).toHaveLength(1)

    await useAuthStore().logout()

    expect(store.entries).toEqual([])
    expect(store.status).toBe('idle')
  })

  it('ignores an answer that arrives after the person signed out', async () => {
    signInAs()
    await useAuthStore().init()
    let release: (groups: (typeof testGroup)[]) => void = () => {}
    vi.mocked(groupService.list).mockReturnValue(new Promise((resolve) => (release = resolve)))
    const store = useOverviewStore()
    const loading = store.load()
    await useAuthStore().logout()
    release([testGroup])
    await loading

    expect(store.entries).toEqual([])
    expect(store.status).toBe('idle')
  })

  it('keeps the entries it shows while a reload runs', async () => {
    vi.mocked(groupService.list).mockResolvedValue([testGroup])
    vi.mocked(statementService.list).mockResolvedValue([testStatement])
    const store = useOverviewStore()
    await store.load()

    const reload = store.load()
    expect(store.status).toBe('ready')
    expect(store.entries).toHaveLength(1)
    await reload
  })

  it('marks a refused account as not retryable, and a network failure as retryable', async () => {
    const store = useOverviewStore()
    vi.mocked(groupService.list).mockRejectedValueOnce(new ApiError('forbidden'))
    await store.load()
    expect(store.status).toBe('error')
    expect(store.retryable).toBe(false)

    vi.mocked(groupService.list).mockRejectedValueOnce(new ApiError('network'))
    await store.load()
    expect(store.retryable).toBe(true)
  })
})
