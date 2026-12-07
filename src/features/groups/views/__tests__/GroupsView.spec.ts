import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/shared/services/apiError'
import { groupService } from '@/features/groups/services/group.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService, testGroup } from '@/test/mocks/groupService'
import GroupsView from '@/features/groups/views/GroupsView.vue'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))

const mounted: { unmount(): void }[] = []

async function mountView() {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'groups', force: true })
  const view = mount(GroupsView, { global: { plugins: [pinia, router] } })
  mounted.push(view)
  await flushPromises()
  return view
}

afterEach(() => mounted.splice(0).forEach((view) => view.unmount()))

beforeEach(() => {
  resetAuthService()
  resetGroupService()
})

describe('GroupsView', () => {
  it('shows a skeleton while the groups load', async () => {
    vi.mocked(groupService.list).mockReturnValue(new Promise(() => {}))
    const view = await mountView()

    expect(view.get('[role="status"]').text()).toBe('Loading your groups…')
  })

  it('lists my groups', async () => {
    const view = await mountView()

    expect(view.text()).toContain('Flat 12')
    expect(view.text()).toContain('2 active members')
  })

  it('invites me to create a group when there are none', async () => {
    vi.mocked(groupService.list).mockResolvedValue([])
    const view = await mountView()

    expect(view.text()).toContain('You have no groups yet')
  })

  it('shows a failed load as an error with a retry, never as an empty list', async () => {
    vi.mocked(groupService.list).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountView()

    expect(view.get('[role="alert"]').text()).toContain("Couldn't reach the server")
    expect(view.text()).not.toContain('You have no groups yet')

    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(view.text()).toContain('Flat 12')
  })

  it('creates a group and opens it', async () => {
    const view = await mountView()
    await view
      .findAll('button')
      .find((b) => b.text() === 'New group')!
      .trigger('click')
    await view.get('#group-name').setValue('Flat 12')
    await view.get('form').trigger('submit')
    await flushPromises()

    expect(groupService.create).toHaveBeenCalledWith({
      name: 'Flat 12',
      timeZone: expect.any(String),
    })
    await vi.waitFor(() =>
      expect(router.currentRoute.value).toMatchObject({ name: 'group', params: { id: 'g-1' } }),
    )
  })

  it('shows a refused create inline and keeps the form', async () => {
    vi.mocked(groupService.create).mockRejectedValueOnce(
      new ApiError('invalid-request', 'bad', null, {
        name: 'You already have a group with this name.',
      }),
    )
    const view = await mountView()
    await view
      .findAll('button')
      .find((b) => b.text() === 'New group')!
      .trigger('click')
    await view.get('#group-name').setValue('Flat 12')
    await view.get('form').trigger('submit')
    await flushPromises()

    expect(view.get('form [role="alert"]').text()).toBe('You already have a group with this name.')
    expect((view.get('#group-name').element as HTMLInputElement).value).toBe('Flat 12')
  })

  it('loads archived groups only when asked', async () => {
    vi.mocked(groupService.list).mockImplementation((archived) =>
      Promise.resolve(
        archived
          ? [{ ...testGroup, id: 'g-old', name: 'Old flat', isArchived: true }]
          : [testGroup],
      ),
    )
    const view = await mountView()
    expect(groupService.list).toHaveBeenCalledTimes(1)

    await view
      .findAll('button')
      .find((b) => b.text() === 'Show archived groups')!
      .trigger('click')
    await flushPromises()

    expect(groupService.list).toHaveBeenLastCalledWith(true)
    expect(view.text()).toContain('Old flat')
  })

  it('opens a group', async () => {
    const view = await mountView()
    await view.get('ul button').trigger('click')
    await vi.waitFor(() =>
      expect(router.currentRoute.value).toMatchObject({ name: 'group', params: { id: 'g-1' } }),
    )
  })
})
