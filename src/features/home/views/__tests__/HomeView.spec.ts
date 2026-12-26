import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/shared/services/apiError'
import { groupService } from '@/features/groups/services/group.service'
import { statementService } from '@/features/statements/services/statement.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService, testGroup } from '@/test/mocks/groupService'
import { resetMeService } from '@/test/mocks/meService'
import { resetStatementService, testStatement } from '@/test/mocks/statementService'
import HomeView from '@/features/home/views/HomeView.vue'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/auth/services/me.service', () => import('@/test/mocks/meService'))
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))
vi.mock(
  '@/features/statements/services/statement.service',
  () => import('@/test/mocks/statementService'),
)

const mounted: { unmount(): void }[] = []

async function mountHome() {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'home', force: true })
  const view = mount(HomeView, { global: { plugins: [pinia, router] } })
  mounted.push(view)
  await flushPromises()
  return view
}

afterEach(() => mounted.splice(0).forEach((view) => view.unmount()))

beforeEach(() => {
  resetAuthService()
  resetMeService()
  resetGroupService()
  resetStatementService()
})

describe('HomeView', () => {
  it('shows a skeleton while the overview loads', async () => {
    vi.mocked(groupService.list).mockReturnValue(new Promise(() => {}))
    const view = await mountHome()

    expect(view.get('[role="status"]').text()).toBe('Loading your overview…')
  })

  it('shows my groups at a glance, with a link to all of them', async () => {
    const view = await mountHome()
    const groups = view.get('section[aria-label="Your groups"]')

    expect(groups.text()).toContain('Flat 12')
    expect(groups.text()).toContain('2 active members')
    expect(groups.find('a[href="/groups"]').exists()).toBe(true)
  })

  it('lists the statements in review as needing attention', async () => {
    vi.mocked(statementService.list).mockResolvedValue([
      testStatement,
      { ...testStatement, id: 's-2', status: 'in_review' },
    ])
    const view = await mountHome()
    const attention = view.get('section[aria-label="Needs attention"]')

    expect(attention.findAll('li')).toHaveLength(1)
    expect(attention.text()).toContain('In review')
  })

  it('lists verified and assigning statements as ready to assign, and opens the assign screen', async () => {
    vi.mocked(statementService.list).mockResolvedValue([
      testStatement,
      { ...testStatement, id: 's-2', status: 'assigning' },
      { ...testStatement, id: 's-3', status: 'finalised' },
    ])
    const view = await mountHome()
    const ready = view.get('section[aria-label="Ready to assign"]')

    expect(ready.findAll('li')).toHaveLength(2)
    await ready.get('button').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('assign'))
  })

  it('says plainly that nothing needs attention', async () => {
    const view = await mountHome()

    expect(view.get('section[aria-label="Needs attention"]').text()).toContain(
      'Nothing needs your attention',
    )
  })

  it('opens a statement from the list', async () => {
    vi.mocked(statementService.list).mockResolvedValue([{ ...testStatement, status: 'in_review' }])
    const view = await mountHome()
    await view.get('section[aria-label="Needs attention"] button').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('statement'))
  })

  it('invites me to create a group when I have none', async () => {
    vi.mocked(groupService.list).mockResolvedValue([])
    const view = await mountHome()

    expect(view.text()).toContain('You have no groups yet')
    expect(view.find('a[href="/groups"]').exists()).toBe(true)
  })

  it('shows a failure as an error with a retry, never as an empty overview', async () => {
    vi.mocked(groupService.list).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountHome()

    expect(view.get('[role="alert"]').text()).toContain("Couldn't reach the server")
    expect(view.text()).not.toContain('Nothing needs your attention')

    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(view.find('[role="alert"]').exists()).toBe(false)
    expect(view.text()).toContain(testGroup.name)
  })
})
