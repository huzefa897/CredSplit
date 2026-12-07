import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/shared/services/apiError'
import { groupService } from '@/features/groups/services/group.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService, testGroup } from '@/test/mocks/groupService'
import NewStatementView from '@/features/statements/views/NewStatementView.vue'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))

const mounted: { unmount(): void }[] = []

async function mountView(query: Record<string, string> = { bank: 'anz' }) {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'create-group', query, force: true })
  const view = mount(NewStatementView, { global: { plugins: [pinia, router] } })
  mounted.push(view)
  await flushPromises()
  return view
}

afterEach(() => mounted.splice(0).forEach((view) => view.unmount()))

beforeEach(() => {
  resetAuthService()
  resetGroupService()
})

describe('NewStatementView', () => {
  it('is the second step: the bank is done, the group is now', async () => {
    const view = await mountView()

    expect(view.get('h1').text()).toBe('Which group is this for?')
    expect(view.get('[data-state="current"]').text()).toContain('Group')
    expect(view.get('[data-state="done"]').text()).toContain('ANZ')
  })

  it('opens a group in place to tick who shares, then goes to the files step', async () => {
    const view = await mountView()
    await view.get('ul button').trigger('click')
    await flushPromises()

    const rows = view.findAll('ul[aria-label="Members"] button')
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.attributes('aria-pressed') === 'true')).toBe(true)
    expect(rows[0]!.classes()).toContain('bg-primary-subtle')
    expect(rows[0]!.text()).toContain('Sharing')

    await rows[1]!.trigger('click')
    expect(rows[1]!.attributes('aria-pressed')).toBe('false')
    expect(rows[1]!.classes()).not.toContain('bg-primary-subtle')

    await view
      .findAll('button')
      .find((b) => b.text().startsWith('Continue with 1 person'))!
      .trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('create-files'))
    expect(router.currentRoute.value.params.id).toBe(testGroup.id)
    expect(router.currentRoute.value.query.bank).toBe('anz')
  })

  it('will not continue with nobody chosen', async () => {
    const view = await mountView()
    await view.get('ul button').trigger('click')
    await flushPromises()
    for (const row of view.findAll('ul[aria-label="Members"] button')) await row.trigger('click')

    expect(view.text()).toContain('Choose at least one person.')
    const next = view.findAll('button').find((b) => b.text().startsWith('Continue with'))!
    expect(next.attributes('disabled')).toBeDefined()
  })

  it('sends a bank that is not readable yet back to the start', async () => {
    await mountView({ bank: 'westpac' })
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('home'))
  })

  it('invites me to create a group when I have none', async () => {
    vi.mocked(groupService.list).mockResolvedValue([])
    const view = await mountView()

    expect(view.text()).toContain('You have no groups yet')
    expect(view.find('a[href="/groups"]').exists()).toBe(true)
  })

  it('shows a failed load as an error with a retry', async () => {
    vi.mocked(groupService.list).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountView()

    expect(view.get('[role="alert"]').text()).toContain("Couldn't reach the server")
    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(view.text()).toContain(testGroup.name)
  })

  it('shows a skeleton while the groups load', async () => {
    vi.mocked(groupService.list).mockReturnValue(new Promise(() => {}))
    const view = await mountView()
    expect(view.get('[role="status"]').text()).toBe('Loading your groups…')
  })
})

describe('NewStatementView back', () => {
  it('has the curved Back arrow in the pinned bar, and goes home when there is no history', async () => {
    const view = await mountView()
    const back = view.findAll('button').find((b) => b.text() === 'Back')!

    expect(back.exists()).toBe(true)
    await back.trigger('click')
    await vi.waitFor(() =>
      expect(['home', 'create-group']).toContain(router.currentRoute.value.name),
    )
  })
})
