import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/services/apiError'
import { groupService } from '@/services/group.service'
import { statementService } from '@/services/statement.service'
import { useCreateStatementStore } from '@/stores/createStatement'
import { resetAuthService } from '@/test/mocks/authService'
import { resetGroupService } from '@/test/mocks/groupService'
import { resetStatementService } from '@/test/mocks/statementService'
import { UploadRefused } from '@/utils/statementErrors'

vi.mock('@/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/services/group.service', () => import('@/test/mocks/groupService'))
vi.mock('@/services/statement.service', () => import('@/test/mocks/statementService'))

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
