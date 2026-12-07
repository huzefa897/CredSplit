import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useStatementReview } from '@/features/statements/composables/useStatementReview'
import { groupService } from '@/features/groups/services/group.service'
import { statementService } from '@/features/statements/services/statement.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService } from '@/test/mocks/groupService'
import {
  resetStatementService,
  testRows,
  testReviewDetail,
  testStatementDetail,
} from '@/test/mocks/statementService'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock(
  '@/features/statements/services/statement.service',
  () => import('@/test/mocks/statementService'),
)
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))

// The composable lives in a component's setup, so mount a bare one around it.
async function review(options?: Partial<Parameters<typeof useStatementReview>[1]>) {
  signInAs()
  setActivePinia(createPinia())
  const callbacks = {
    closeRowTable: vi.fn(),
    closeUnmatched: vi.fn(),
    onDiscarded: vi.fn(),
    ...options,
  }
  let result!: ReturnType<typeof useStatementReview>
  mount(
    defineComponent({
      setup() {
        result = useStatementReview(ref(testStatementDetail.id), callbacks)
        return () => null
      },
    }),
    { global: { plugins: [createPinia()] } },
  )
  await flushPromises()
  return { review: result, callbacks }
}

beforeEach(() => {
  resetAuthService()
  resetGroupService()
  resetStatementService()
})

describe('useStatementReview', () => {
  it('loads the statement and derives its review state', async () => {
    vi.mocked(statementService.get).mockResolvedValue({ ...testReviewDetail })
    const { review: r } = await review()

    expect(r.statement.value?.id).toBe(testStatementDetail.id)
    expect(r.inReview.value).toBe(testReviewDetail.status === 'in_review')
    expect(r.visibleRows.value.length).toBeLessThanOrEqual(r.shownRows.value.length)
  })

  it('filters the rows by the search text', async () => {
    const { review: r } = await review()
    const all = r.shownRows.value.length

    r.query.value = 'zzz-no-such-row'
    expect(r.shownRows.value).toHaveLength(0)
    r.query.value = ''
    expect(r.shownRows.value).toHaveLength(all)
    expect(all).toBe(testRows.length)
  })

  it('shows a failed write as an action error and clears busy', async () => {
    const { review: r } = await review()
    vi.mocked(statementService.confirmKinds).mockRejectedValueOnce(new Error('Nope'))

    await r.confirmKinds([1])

    expect(r.actionError.value).toBe('Nope')
    expect(r.busy.value).toBe(false)
  })

  it('shows a failed form write in the form error instead', async () => {
    const { review: r } = await review()
    vi.mocked(statementService.setParticipants).mockRejectedValueOnce(new Error('Bad member'))

    await r.saveParticipants(['m1'])

    expect(r.formError.value).toBe('Bad member')
    expect(r.actionError.value).toBeNull()
  })

  it('reads the cards of the group again once a correction verifies the statement', async () => {
    vi.mocked(statementService.get).mockResolvedValue({ ...testReviewDetail })
    const { review: r } = await review()
    const cards = vi.mocked(groupService.listCards)
    cards.mockClear()

    vi.mocked(statementService.editRow).mockResolvedValue({
      ...testReviewDetail,
      status: 'verified',
      version: testReviewDetail.version + 1,
    })
    await r.editRow(testRows[0]!.id, { description: 'Fixed' })
    await flushPromises()

    expect(cards).toHaveBeenCalledTimes(1)
  })
})
