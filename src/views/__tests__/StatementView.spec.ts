import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/services/apiError'
import { statementService } from '@/services/statement.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import {
  resetStatementService,
  testReviewDetail,
  testStatementDetail,
} from '@/test/mocks/statementService'
import StatementView from '@/views/StatementView.vue'

vi.mock('@/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/services/statement.service', () => import('@/test/mocks/statementService'))

const mounted: { unmount(): void }[] = []

async function mountView() {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'statement', params: { id: testStatementDetail.id }, force: true })
  const view = mount(StatementView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  mounted.push(view)
  await flushPromises()
  return view
}

afterEach(() => mounted.splice(0).forEach((view) => view.unmount()))
beforeEach(() => {
  resetAuthService()
  resetStatementService()
})

describe('StatementView', () => {
  it('shows a skeleton while the statement loads', async () => {
    vi.mocked(statementService.get).mockReturnValue(new Promise(() => {}))
    const view = await mountView()

    expect(view.get('[role="status"]').text()).toBe('Loading the statement…')
  })

  it('shows a failed load as an error with a retry', async () => {
    vi.mocked(statementService.get).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountView()

    expect(view.get('[role="alert"]').text()).toContain("Couldn't reach the server")
    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(view.get('h1').text()).toContain('Statement')
  })

  it('shows a verified statement with its checks and no editing', async () => {
    const view = await mountView()

    expect(view.get('[data-testid="status"]').text()).toBe('Verified')
    expect(view.text()).toContain('All checks passed')
    expect(view.text()).not.toContain('Lines in the PDF with no row')
    expect(view.findAll('button').some((b) => b.text() === 'Edit')).toBe(false)
  })

  it('shows what failed in review, with the unmatched PDF lines and edit buttons', async () => {
    vi.mocked(statementService.get).mockResolvedValue(testReviewDetail)
    const view = await mountView()

    expect(view.get('[data-testid="status"]').text()).toBe('In review')
    expect(view.text()).toContain('2 of 5 checks failed')
    expect(view.text()).toContain('Lines in the PDF with no row')
    expect(view.findAll('button').some((b) => b.text() === 'Edit')).toBe(true)
  })

  it('asks before discarding and goes back to the group afterwards', async () => {
    vi.mocked(statementService.get).mockResolvedValue(testReviewDetail)
    const view = await mountView()
    await view
      .findAll('button')
      .find((b) => b.text() === 'Discard statement')!
      .trigger('click')

    expect(statementService.discard).not.toHaveBeenCalled()
    const confirm = view.findAll('button').filter((b) => b.text() === 'Discard statement')[0]
    await confirm!.trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('group'))

    expect(statementService.discard).toHaveBeenCalled()
  })
})
