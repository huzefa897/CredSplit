import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/services/apiError'
import { groupService } from '@/services/group.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService, testGroup } from '@/test/mocks/groupService'
import NewStatementView from '@/views/NewStatementView.vue'

vi.mock('@/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/services/group.service', () => import('@/test/mocks/groupService'))

const mounted: { unmount(): void }[] = []

async function mountView(query: Record<string, string> = { bank: 'anz' }) {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'new-statement', query, force: true })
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

  it('lists my groups and goes to the files step with the chosen group', async () => {
    const view = await mountView()
    await view.get('ul button').trigger('click')

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('statement-upload'))
    expect(router.currentRoute.value.params.id).toBe(testGroup.id)
    expect(router.currentRoute.value.query.bank).toBe('anz')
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
