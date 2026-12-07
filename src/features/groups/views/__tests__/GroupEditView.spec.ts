import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/shared/services/apiError'
import { groupService } from '@/features/groups/services/group.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService, testGroupDetail } from '@/test/mocks/groupService'
import GroupEditView from '@/features/groups/views/GroupEditView.vue'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))

const mounted: { unmount(): void }[] = []

async function mountView() {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'group-edit', params: { id: 'g-1' }, force: true })
  const view = mount(GroupEditView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  mounted.push(view)
  await flushPromises()
  return view
}

const dialogButton = (text: string) =>
  [...document.body.querySelectorAll('[role="alertdialog"] button')].find(
    (b) => b.textContent?.trim() === text,
  ) as HTMLButtonElement

const buttonByText = (view: Awaited<ReturnType<typeof mountView>>, text: string) =>
  view.findAll('button').find((b) => b.text() === text)!

afterEach(() => mounted.splice(0).forEach((view) => view.unmount()))

beforeEach(() => {
  resetAuthService()
  resetGroupService()
})

describe('GroupEditView', () => {
  it('is its own page with only the group’s name, time zone and members', async () => {
    const view = await mountView()

    expect(view.get('h1').text()).toBe('Edit group')
    expect((view.get('#group-name').element as HTMLInputElement).value).toBe('Flat 12')
    expect(view.find('#group-time-zone').exists()).toBe(true)
    expect(view.text()).toContain('Alex')
    expect(view.find('#new-member-name').exists()).toBe(false)
    expect(view.text()).not.toContain('Statements')
    expect(view.text()).not.toContain('Cards')
  })

  it('has Back and Save changes in the pinned bar', async () => {
    const view = await mountView()
    const labels = view
      .get('[role="toolbar"]')
      .findAll('button')
      .map((b) => b.text())
    expect(labels).toEqual(['Back', 'Save changes'])

    await buttonByText(view, 'Back').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('group'))
  })

  it('closes the add-member field with its Cancel button', async () => {
    const view = await mountView()
    await buttonByText(view, 'Add').trigger('click')
    await buttonByText(view, 'Cancel').trigger('click')

    expect(view.find('#new-member-name').exists()).toBe(false)
  })

  it('shows an Add button in the Members row that opens the add-member field', async () => {
    const view = await mountView()
    expect(view.find('#new-member-name').exists()).toBe(false)

    await buttonByText(view, 'Add').trigger('click')
    expect(view.find('#new-member-name').exists()).toBe(true)
    await buttonByText(view, 'Add').trigger('click')
    expect(view.find('#new-member-name').exists()).toBe(false)
  })

  it('saves the name and time zone, then returns to the group', async () => {
    const view = await mountView()
    await view.get('#group-name').setValue('Flat 13')
    await view.get('#group-name').element.closest('form')!.dispatchEvent(new Event('submit'))
    await flushPromises()

    expect(groupService.update).toHaveBeenCalledWith('g-1', {
      name: 'Flat 13',
      timeZone: 'Australia/Sydney',
    })
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('group'))
  })

  it('shows a refused save inline and stays on the page', async () => {
    vi.mocked(groupService.update).mockRejectedValueOnce(
      new ApiError('conflict', 'x', 'duplicate_name'),
    )
    const view = await mountView()
    await view.get('#group-name').element.closest('form')!.dispatchEvent(new Event('submit'))
    await flushPromises()

    expect(view.find('[role="alert"]').exists()).toBe(true)
    expect(router.currentRoute.value.name).toBe('group-edit')
  })

  it('adds a member and closes the field once the backend accepts it', async () => {
    const view = await mountView()
    await buttonByText(view, 'Add').trigger('click')
    await view.get('#new-member-name').setValue('Sam')
    await view.get('#new-member-name').element.closest('form')!.dispatchEvent(new Event('submit'))
    await flushPromises()

    expect(groupService.addMember).toHaveBeenCalledWith('g-1', { name: 'Sam' })
    expect(view.find('#new-member-name').exists()).toBe(false)
  })

  it('asks before deactivating a member and shows a refusal inline', async () => {
    vi.mocked(groupService.updateMember).mockRejectedValueOnce(
      new ApiError('conflict', 'no', 'last_active_member'),
    )
    const view = await mountView()
    await view.get('[aria-label="Deactivate Alex"]').trigger('click')
    await flushPromises()
    expect(groupService.updateMember).not.toHaveBeenCalled()
    dialogButton('Deactivate member').click()
    await flushPromises()

    expect(view.get('[role="alert"]').text()).toBe('A group needs at least one active member.')
  })

  it('sends an archived group back to its own page', async () => {
    vi.mocked(groupService.get).mockResolvedValue({ ...testGroupDetail, isArchived: true })
    await mountView()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('group'))
  })

  it('shows a failed load as an error with a retry', async () => {
    vi.mocked(groupService.get).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountView()

    expect(view.get('[role="alert"]').text()).toContain("Couldn't reach the server")
    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(view.get('h1').text()).toBe('Edit group')
  })
})
