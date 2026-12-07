import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/shared/services/apiError'
import { statementService } from '@/features/statements/services/statement.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService } from '@/test/mocks/groupService'
import { resetStatementService, testStatement } from '@/test/mocks/statementService'
import StatementsView from '@/features/statements/views/StatementsView.vue'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))
vi.mock(
  '@/features/statements/services/statement.service',
  () => import('@/test/mocks/statementService'),
)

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

describe('StatementsView drafts', () => {
  const assigning = { ...testStatement, id: 's-3', status: 'assigning' as const }

  it('shows the drafts when nothing has been split yet', async () => {
    const view = await mountView()
    const pressed = view.findAll('button[aria-pressed="true"]')

    expect(pressed[0]!.text()).toContain('Drafts')
    expect(view.text()).toContain('Flat 12')
  })

  it('keeps statements that have not been split out of the Statements tab', async () => {
    vi.mocked(statementService.list).mockResolvedValue([testStatement, assigning])
    const view = await mountView()

    expect(view.get('button[aria-pressed="true"]').text()).toContain('Statements')
    expect(view.findAll('ul[aria-label="Statements"] > li')).toHaveLength(1)
    const tabs = view.findAll('[aria-label="Show"] button')
    expect(tabs[0]!.text()).toContain('1')
    expect(tabs[1]!.text()).toContain('1')

    await tabs[1]!.trigger('click')
    expect(view.get('button[aria-pressed="true"]').text()).toContain('Drafts')
    expect(view.text()).toContain('Verified')
    expect(view.text()).not.toContain('Assigning')
  })

  it('says so when nothing has been split', async () => {
    const view = await mountView()
    await view.findAll('[aria-label="Show"] button')[0]!.trigger('click')

    expect(view.text()).toContain('Nothing has been split yet')
  })
})

describe('StatementsView group filter', () => {
  it('narrows to one group from ?group= and clears with the chip', async () => {
    vi.mocked(statementService.list).mockResolvedValue([
      testStatement,
      { ...testStatement, id: 's-other', groupId: 'g-other' },
    ])
    signInAs()
    const pinia = createPinia()
    setActivePinia(pinia)
    await router.push({ name: 'statements', query: { group: testStatement.groupId }, force: true })
    const view = mount(StatementsView, { global: { plugins: [pinia, router] } })
    mounted.push(view)
    await flushPromises()

    expect(view.find('[data-testid="group-filter"]').exists()).toBe(true)
    expect(view.findAll('ul[aria-label="Statements"] > li')).toHaveLength(1)

    await view.get('[data-testid="group-filter"] button').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.query.group).toBeUndefined())
    expect(view.find('[data-testid="group-filter"]').exists()).toBe(false)
  })
})
