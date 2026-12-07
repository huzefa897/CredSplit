import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/services/apiError'
import { groupService } from '@/features/groups/services/group.service'
import { statementService } from '@/features/statements/services/statement.service'
import { useCreateStatementStore } from '@/features/statements/stores/createStatement'
import { resetAuthService } from '@/test/mocks/authService'
import { resetGroupService } from '@/test/mocks/groupService'
import { resetStatementService } from '@/test/mocks/statementService'
import { UploadRefused } from '@/features/statements/utils/statementErrors'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))
vi.mock(
  '@/features/statements/services/statement.service',
  () => import('@/test/mocks/statementService'),
)

beforeEach(() => {
  setActivePinia(createPinia())
  resetAuthService()
  resetGroupService()
  resetStatementService()
})

describe('createStatement store', () => {
  it('loads the groups it offers', async () => {
    const store = useCreateStatementStore()
    await store.loadGroups()

    expect(store.status).toBe('ready')
    expect(store.groups.length).toBeGreaterThan(0)
  })

  it('shows a failed load as an error, not an empty list', async () => {
    vi.mocked(groupService.list).mockRejectedValueOnce(new ApiError('network'))
    const store = useCreateStatementStore()
    await store.loadGroups()

    expect(store.status).toBe('error')
    expect(store.error).toContain("Couldn't reach the server")
  })

  it('turns a refused upload into UploadRefused with its code', async () => {
    vi.mocked(statementService.upload).mockRejectedValueOnce(
      new ApiError('invalid-request', 'x', 'not_pdf'),
    )
    const store = useCreateStatementStore()
    const file = new File(['x'], 'a.pdf')

    await expect(store.upload('g-1', { file })).rejects.toMatchObject({
      name: 'UploadRefused',
      code: 'not_pdf',
    })
    await expect(store.upload('g-1', { file })).resolves.toBeDefined()
    expect(UploadRefused).toBeDefined()
  })
})

describe('createStatement store people', () => {
  it('opens a group, ticks its active members and saves them on a verified statement', async () => {
    const store = useCreateStatementStore()
    await store.openGroup('g-1')
    expect(store.selectedIds.length).toBe(store.members!.filter((m) => m.isActive).length)

    store.toggleMember(store.selectedIds[0]!)
    expect(store.confirmPeople()).toBe('g-1')
    const detail = await statementService.upload('g-1', { file: new File(['x'], 'a.pdf') })
    await store.shareWith({ ...detail, status: 'verified' }, 'g-1')
    expect(statementService.setParticipants).toHaveBeenCalledWith(
      detail.id,
      detail.version,
      store.selectedIds,
    )
  })

  it('leaves a statement in review for the statement page to ask later', async () => {
    const store = useCreateStatementStore()
    await store.openGroup('g-1')
    store.confirmPeople()
    const detail = await statementService.upload('g-1', { file: new File(['x'], 'a.pdf') })
    await store.shareWith({ ...detail, status: 'in_review' }, 'g-1')
    expect(statementService.setParticipants).not.toHaveBeenCalled()
  })

  it('uses the chosen people once: a later upload to the same group does not inherit them', async () => {
    const store = useCreateStatementStore()
    await store.openGroup('g-1')
    store.confirmPeople()
    const detail = await statementService.upload('g-1', { file: new File(['x'], 'a.pdf') })
    await store.shareWith({ ...detail, status: 'verified' }, 'g-1')
    vi.mocked(statementService.setParticipants).mockClear()

    await store.shareWith({ ...detail, status: 'verified' }, 'g-1')
    expect(statementService.setParticipants).not.toHaveBeenCalled()
  })

  it('shows members that failed to load as an error', async () => {
    vi.mocked(groupService.get).mockRejectedValueOnce(new ApiError('network'))
    const store = useCreateStatementStore()
    await store.openGroup('g-1')
    expect(store.membersError).toContain("Couldn't reach the server")
    expect(store.members).toBeNull()
  })
})
