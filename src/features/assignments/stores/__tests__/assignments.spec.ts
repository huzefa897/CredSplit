import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/services/apiError'
import { assignmentService } from '@/features/assignments/services/assignment.service'
import { useAssignmentsStore } from '@/features/assignments/stores/assignments'
import { resetAuthService } from '@/test/mocks/authService'
import {
  resetAssignmentService,
  result,
  testAssignedRows,
  testCategories,
} from '@/test/mocks/assignmentService'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock(
  '@/features/assignments/services/assignment.service',
  () => import('@/test/mocks/assignmentService'),
)

const MEMBERS = ['m-1', 'm-2']

async function loaded() {
  const store = useAssignmentsStore()
  await store.load('s-1', MEMBERS)
  return store
}

beforeEach(() => {
  setActivePinia(createPinia())
  resetAuthService()
  resetAssignmentService()
})

describe('loading', () => {
  it('loads the rows, the state and every category (archived too)', async () => {
    const store = await loaded()
    expect(store.status).toBe('ready')
    expect(store.rows).toEqual(testAssignedRows)
    expect(store.categories).toEqual(testCategories)
    expect(store.activeCategories.map((c) => c.id)).toEqual(['c-1', 'c-2'])
    expect(store.version).toBe(1)
  })

  it('is an error with a message, never an empty list, when it fails', async () => {
    vi.mocked(assignmentService.rows).mockRejectedValueOnce(new ApiError('network'))
    const store = await loaded()
    expect(store.status).toBe('error')
    expect(store.error).toMatch(/reach the server/i)
    expect(store.rows).toEqual([])
  })

  it('leaves card payments out of the count', async () => {
    vi.mocked(assignmentService.rows).mockResolvedValueOnce([
      ...testAssignedRows,
      { ...testAssignedRows[0]!, id: 9, kind: 'payment', amountCents: -50000 },
    ])
    const store = await loaded()
    expect(store.rows).toHaveLength(5)
    expect(store.progress.total).toBe(4)
  })

  it('counts the real rows on screen', async () => {
    const store = await loaded()
    expect(store.progress).toEqual({
      total: 4,
      assigned: 0,
      suggested: 1,
      skipped: 0,
      unassigned: 3,
    })
  })
})

describe('assigning', () => {
  it('shows the change at once, without amounts of its own, then keeps the backend’s answer', async () => {
    const store = await loaded()
    let answer: (r: ReturnType<typeof result>) => void = () => {}
    vi.mocked(assignmentService.assign).mockReturnValueOnce(new Promise((r) => (answer = r)))
    const done = store.assign([2], { shares: { 'm-1': 9, 'm-2': 1 } })
    expect(store.saveState).toBe('saving')
    expect(store.rows[1]).toMatchObject({
      status: 'assigned',
      shares: [
        { memberId: 'm-1', shares: 9, amountCents: null },
        { memberId: 'm-2', shares: 1, amountCents: null },
      ],
    })
    const confirmed = {
      ...store.rows[1]!,
      version: 1,
      shares: [
        { memberId: 'm-1', shares: 9, amountCents: 12600 },
        { memberId: 'm-2', shares: 1, amountCents: 1400 },
      ],
    }
    answer(result([confirmed], { version: 2 }))
    expect(await done).toBe(true)
    expect(store.rows[1]!.version).toBe(1)
    expect(store.rows[1]!.shares.map((s) => s.amountCents)).toEqual([12600, 1400])
    expect(store.version).toBe(2)
    expect(store.saveState).toBe('saved')
    expect(store.canUndo).toBe(true)
  })

  it('shows combined as one share each and a member as all shares, amounts left to the backend', async () => {
    const store = await loaded()
    vi.mocked(assignmentService.assign).mockReturnValue(new Promise(() => {}))
    void store.assign([1], { combined: true })
    expect(store.rows[0]!.shares).toEqual([
      { memberId: 'm-1', shares: 1, amountCents: null },
      { memberId: 'm-2', shares: 1, amountCents: null },
    ])
    void store.assign([2], { member: 'm-2' })
    expect(store.rows[1]!.shares).toEqual([{ memberId: 'm-2', shares: 1, amountCents: null }])
  })

  it('sends the statement and row versions, never an amount', async () => {
    const store = await loaded()
    await store.assign([1], { member: 'm-1' }, 'c-1')
    expect(assignmentService.assign).toHaveBeenCalledWith(
      's-1',
      [1],
      { member: 'm-1' },
      { version: 1, rowVersions: { '1': 0 } },
      'c-1',
    )
  })

  it('puts the rows back and says why when the backend refuses', async () => {
    const store = await loaded()
    vi.mocked(assignmentService.assign).mockRejectedValueOnce(
      new ApiError('conflict', 'x', 'statement_finalised'),
    )
    expect(await store.assign([1], { member: 'm-1' })).toBe(false)
    expect(store.rows[0]!.status).toBe('unassigned')
    expect(store.rows[0]!.shares).toEqual([])
    expect(store.notice).toMatch(/finalised/)
    expect(store.saveState).toBe('error')
  })

  it('reloads and says so when a row changed somewhere else', async () => {
    const store = await loaded()
    vi.mocked(assignmentService.assign).mockRejectedValueOnce(
      new ApiError('conflict', 'x', 'stale_rows'),
    )
    vi.mocked(assignmentService.rows).mockResolvedValueOnce([
      { ...testAssignedRows[0]!, status: 'skipped' },
    ])
    await store.assign([1], { member: 'm-1' })
    expect(store.rows).toHaveLength(1)
    expect(store.rows[0]!.status).toBe('skipped')
    expect(store.notice).toMatch(/changed somewhere else/)
  })

  it('sends changes one at a time, in order, each with the version the last one left', async () => {
    const store = await loaded()
    const order: string[] = []
    let first: (r: ReturnType<typeof result>) => void = () => {}
    vi.mocked(assignmentService.assign)
      .mockImplementationOnce(() => {
        order.push('start 1')
        return new Promise((r) => (first = r))
      })
      .mockImplementationOnce(() => {
        order.push('start 2')
        return Promise.resolve(result([], { version: 9 }))
      })
    const a = store.assign([1], { member: 'm-1' })
    const b = store.assign([1], { member: 'm-2' })
    await Promise.resolve()
    expect(order).toEqual(['start 1'])
    first(result([{ ...store.rows[0]!, version: 1 }], { version: 5 }))
    await Promise.all([a, b])
    expect(order).toEqual(['start 1', 'start 2'])
    expect(vi.mocked(assignmentService.assign).mock.calls[1]![3]).toEqual({
      version: 5,
      rowVersions: { '1': 1 },
    })
  })
})

describe('skip, category, suggestions, undo', () => {
  it('skips (clearing shares) and brings back', async () => {
    const store = await loaded()
    vi.mocked(assignmentService.skip).mockReturnValue(new Promise(() => {}))
    void store.skip([3])
    expect(store.rows[2]).toMatchObject({ status: 'skipped', shares: [], suggestedBy: null })
    vi.mocked(assignmentService.unskip).mockReturnValue(new Promise(() => {}))
    void store.unskip([3])
    expect(store.rows[2]!.status).toBe('unassigned')
  })

  it('sets and clears a category without touching the owner', async () => {
    const store = await loaded()
    vi.mocked(assignmentService.setCategory).mockReturnValue(new Promise(() => {}))
    void store.setCategory([3], 'c-2')
    expect(store.rows[2]).toMatchObject({ categoryId: 'c-2', status: 'suggested' })
  })

  it('accepts one suggestion or all of them', async () => {
    const store = await loaded()
    vi.mocked(assignmentService.acceptSuggestions).mockReturnValue(new Promise(() => {}))
    void store.acceptSuggestions()
    expect(store.rows[2]!.status).toBe('assigned')
    await vi.waitFor(() =>
      expect(assignmentService.acceptSuggestions).toHaveBeenCalledWith(
        's-1',
        { version: 1, rowVersions: { '3': 0 } },
        undefined,
      ),
    )
  })

  it('takes what the backend says for undo and redo', async () => {
    const store = await loaded()
    vi.mocked(assignmentService.undo).mockResolvedValueOnce(
      result([{ ...testAssignedRows[0]!, version: 3 }], { canUndo: false, canRedo: true }),
    )
    await store.undo()
    expect(store.rows[0]!.version).toBe(3)
    expect(store.canUndo).toBe(false)
    expect(store.canRedo).toBe(true)
  })

  it('tells the person when there is nothing to undo', async () => {
    const store = await loaded()
    vi.mocked(assignmentService.undo).mockRejectedValueOnce(
      new ApiError('conflict', 'x', 'nothing_to_undo'),
    )
    await store.undo()
    expect(store.notice).toBe('There is nothing to undo.')
  })
})

describe('categories', () => {
  it('adds, renames, archives and deletes after the backend confirms', async () => {
    const store = await loaded()
    await store.createCategory('Pets')
    expect(store.categories[store.categories.length - 1]).toMatchObject({
      id: 'c-new',
      name: 'Pets',
    })
    await store.updateCategory('c-1', { archived: true })
    expect(store.categories.find((c) => c.id === 'c-1')?.archived).toBe(true)
    await store.deleteCategory('c-2')
    expect(store.categories.some((c) => c.id === 'c-2')).toBe(false)
  })

  it('leaves the list alone and throws the reason when refused', async () => {
    const store = await loaded()
    vi.mocked(assignmentService.deleteCategory).mockRejectedValueOnce(
      new ApiError('conflict', 'x', 'category_in_use'),
    )
    await expect(store.deleteCategory('c-1')).rejects.toThrow(/in use/)
    expect(store.categories.some((c) => c.id === 'c-1')).toBe(true)
  })
})

describe('summary', () => {
  it('keeps what each person owes as the backend worked it out', async () => {
    const store = useAssignmentsStore()
    await store.loadSummary('s-1')
    expect(store.summaryStatus).toBe('ready')
    expect(store.summary?.people.map((p) => p.totalCents)).toEqual([6000, 12000])
  })

  it('shows a failed load as an error and no totals', async () => {
    vi.mocked(assignmentService.summary).mockRejectedValueOnce(new ApiError('network', 'down'))
    const store = useAssignmentsStore()
    await store.loadSummary('s-1')
    expect(store.summaryStatus).toBe('error')
    expect(store.summary).toBeNull()
    expect(store.summaryError).toBeTruthy()
  })
})

describe('previewSplit', () => {
  it('asks the backend, saving nothing, and does no division of its own', async () => {
    const store = await loaded()
    const answer = {
      parts: [{ memberId: 'm-1', shares: 3, amountCents: 4590 }],
      allocatedCents: 4590,
    }
    vi.mocked(assignmentService.previewSplit).mockResolvedValue(answer)
    expect(await store.previewSplit(4590, { shares: { 'm-1': 3 } })).toEqual(answer)
    expect(assignmentService.previewSplit).toHaveBeenCalledWith('s-1', 4590, {
      shares: { 'm-1': 3 },
    })
    expect(assignmentService.assign).not.toHaveBeenCalled()
  })

  it('is null when no statement is open', async () => {
    setActivePinia(createPinia())
    expect(await useAssignmentsStore().previewSplit(100, { combined: true })).toBeNull()
  })
})
