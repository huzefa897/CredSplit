import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/services/apiError'
import { statementService } from '@/services/statement.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService } from '@/test/mocks/groupService'
import { resetStatementService, testStatement } from '@/test/mocks/statementService'
import StatementsView from '@/views/StatementsView.vue'

vi.mock('@/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/services/group.service', () => import('@/test/mocks/groupService'))
vi.mock('@/services/statement.service', () => import('@/test/mocks/statementService'))

const mounted: { unmount(): void }[] = []

async function mountView() {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'statements', force: true })
  const view = mount(StatementsView, { global: { plugins: [pinia, router] } })
  mounted.push(view)
  await flushPromises()
  return view
}

afterEach(() => mounted.splice(0).forEach((view) => view.unmount()))

beforeEach(() => {
  resetAuthService()
  resetGroupService()
  resetStatementService()
})

describe('StatementsView', () => {
  it('shows a skeleton while the statements load', async () => {
    vi.mocked(statementService.list).mockReturnValue(new Promise(() => {}))
    const view = await mountView()

    expect(view.get('[role="status"]').text()).toBe('Loading your statements…')
  })

  it('lists statements across groups, each naming its group', async () => {
    const view = await mountView()

    expect(view.get('h1').text()).toBe('Statements')
    expect(view.text()).toContain('Flat 12')
    expect(view.text()).toContain('Verified')
  })

  it('puts statements in review under their own heading', async () => {
    vi.mocked(statementService.list).mockResolvedValue([
      testStatement,
      { ...testStatement, id: 's-2', status: 'in_review' },
    ])
    const view = await mountView()

    const heading = view.findAll('h2').find((h) => h.text() === 'Needs attention')
    expect(heading).toBeDefined()
    expect(view.get('section[aria-label="Needs attention"]').text()).toContain('In review')
  })

  it('opens the statement’s own page', async () => {
    const view = await mountView()
    await view.get('ul button').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('statement'))
    expect(router.currentRoute.value.params.id).toBe('s-1')
  })

  it('says so when there are no statements, pointing at groups', async () => {
    vi.mocked(statementService.list).mockResolvedValue([])
    const view = await mountView()

    expect(view.text()).toContain('No statements yet')
    expect(view.find('a[href="/groups"]').exists()).toBe(true)
  })

  it('shows a failure as an error with a retry, never as an empty list', async () => {
    vi.mocked(statementService.list).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountView()

    expect(view.get('[role="alert"]').text()).toContain("Couldn't reach the server")
    expect(view.text()).not.toContain('No statements yet')

    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(view.find('[role="alert"]').exists()).toBe(false)
    expect(view.text()).toContain('Flat 12')
  })
})
