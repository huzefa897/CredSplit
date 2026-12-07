import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/services/apiError'
import { groupService } from '@/services/group.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService, testGroupDetail } from '@/test/mocks/groupService'
import { resetStatementService } from '@/test/mocks/statementService'
import { statementService } from '@/services/statement.service'
import GroupView from '@/views/GroupView.vue'

vi.mock('@/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/services/group.service', () => import('@/test/mocks/groupService'))
vi.mock('@/services/statement.service', () => import('@/test/mocks/statementService'))

const mounted: { unmount(): void }[] = []

async function mountView() {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'group', params: { id: 'g-1' }, force: true })
  const view = mount(GroupView, { global: { plugins: [pinia, router] }, attachTo: document.body })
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
  resetStatementService()
})

describe('GroupView', () => {
  it('lists the group’s statements and opens one', async () => {
    const view = await mountView()

    expect(view.get('ul[aria-label="Statements"]').text()).toContain('transactions')
    await view.get('ul[aria-label="Statements"] button').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('statement'))
  })

  it('no longer has an Upload a statement button (the Create flow starts it)', async () => {
    const view = await mountView()
    expect(buttonByText(view, 'Upload a statement')).toBeUndefined()
  })

  it('shows the actions in the pinned bar after a curved Back, and Back goes to the groups', async () => {
    const view = await mountView()
    const labels = view
      .get('[role="toolbar"]')
      .findAll('button')
      .map((b) => b.text())

    expect(labels).toEqual(['Back', 'Edit group', 'Archive'])
    await buttonByText(view, 'Back').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('groups'))
  })

  it('shows the member actions only while editing the group', async () => {
    const view = await mountView()
    expect(view.find('[aria-label="Rename Alex"]').exists()).toBe(false)

    await buttonByText(view, 'Edit group').trigger('click')
    expect(view.find('[aria-label="Rename Alex"]').exists()).toBe(true)
  })

  it('shows a failed statement load as an error with a retry', async () => {
    vi.mocked(statementService.list).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountView()

    expect(view.text()).toContain("Couldn't reach the server")
  })

  it('shows the group’s cards', async () => {
    const view = await mountView()

    expect(view.get('ul[aria-label="Cards"]').text()).toContain('••9001')
  })

  it('shows a skeleton while the group loads', async () => {
    vi.mocked(groupService.get).mockReturnValue(new Promise(() => {}))
    const view = await mountView()

    expect(view.get('[role="status"]').text()).toBe('Loading the group…')
  })

  it('shows the group, its time zone and its members', async () => {
    const view = await mountView()

    expect(view.get('h1').text()).toBe('Flat 12')
    expect(view.text()).toContain('Australia/Sydney')
    expect(view.text()).toContain('Alex')
    expect(view.text()).toContain('Owner')
  })

  it('shows a failed load as an error with a retry', async () => {
    vi.mocked(groupService.get).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountView()

    expect(view.get('[role="alert"]').text()).toContain("Couldn't reach the server")
    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(view.get('h1').text()).toBe('Flat 12')
  })

  it('has no add-member bar on the page, only in Edit group', async () => {
    const view = await mountView()
    expect(view.find('#new-member-name').exists()).toBe(false)

    await buttonByText(view, 'Edit group').trigger('click')
    expect(view.find('#new-member-name').exists()).toBe(true)
  })

  it('adds a member and clears the field once the backend accepts it', async () => {
    const view = await mountView()
    await buttonByText(view, 'Edit group').trigger('click')
    await view.get('#new-member-name').setValue('Sam')
    await view.get('#new-member-name').element.closest('form')!.dispatchEvent(new Event('submit'))
    await flushPromises()

    expect(groupService.addMember).toHaveBeenCalledWith('g-1', { name: 'Sam' })
    expect((view.get('#new-member-name').element as HTMLInputElement).value).toBe('')
  })

  it('shows a refused member change inline', async () => {
    vi.mocked(groupService.updateMember).mockRejectedValueOnce(
      new ApiError('conflict', 'no', 'last_active_member'),
    )
    const view = await mountView()
    await buttonByText(view, 'Edit group').trigger('click')
    await view.get('[aria-label="Deactivate Alex"]').trigger('click')
    await flushPromises()
    expect(groupService.updateMember).not.toHaveBeenCalled()
    dialogButton('Deactivate member').click()
    await flushPromises()

    expect(view.get('[role="alert"]').text()).toBe('A group needs at least one active member.')
  })

  it('asks before archiving, then shows the group as archived and read-only', async () => {
    const view = await mountView()
    await buttonByText(view, 'Archive').trigger('click')
    expect(groupService.archive).not.toHaveBeenCalled()

    await flushPromises()
    expect(document.body.textContent).toContain('Archive Flat 12?')
    dialogButton('Archive group').click()
    await flushPromises()

    expect(groupService.archive).toHaveBeenCalledWith('g-1')
    expect(view.text()).toContain('Archived')
    expect(buttonByText(view, 'Edit group')).toBeUndefined()
    expect(view.find('[aria-label="Rename Alex"]').exists()).toBe(false)
    expect(buttonByText(view, 'Restore group').exists()).toBe(true)
  })

  it('restores an archived group', async () => {
    vi.mocked(groupService.get).mockResolvedValue({ ...testGroupDetail, isArchived: true })
    const view = await mountView()
    await buttonByText(view, 'Restore group').trigger('click')
    await flushPromises()

    expect(groupService.restore).toHaveBeenCalledWith('g-1')
    expect(buttonByText(view, 'Edit group')).toBeDefined()
  })

  it('shows a refused restore inline', async () => {
    vi.mocked(groupService.get).mockResolvedValue({ ...testGroupDetail, isArchived: true })
    vi.mocked(groupService.restore).mockRejectedValueOnce(
      new ApiError('conflict', 'no', 'name_taken'),
    )
    const view = await mountView()
    await buttonByText(view, 'Restore group').trigger('click')
    await flushPromises()

    expect(view.get('[role="alert"]').text()).toContain('already has this name')
  })

  it('renames the group', async () => {
    const view = await mountView()
    await buttonByText(view, 'Edit group').trigger('click')
    await view.get('#group-name').setValue('Flat 13')
    await view.get('#group-name').element.closest('form')!.dispatchEvent(new Event('submit'))
    await flushPromises()

    expect(groupService.update).toHaveBeenCalledWith('g-1', {
      name: 'Flat 13',
      timeZone: 'Australia/Sydney',
    })
  })
})

describe('GroupView editing in place', () => {
  it('turns the title and time zone into fields where they are, with Save and Cancel in the bar', async () => {
    const view = await mountView()
    await buttonByText(view, 'Edit group').trigger('click')

    expect(view.find('h1').exists()).toBe(false)
    expect((view.get('#group-name').element as HTMLInputElement).value).toBe('Flat 12')
    expect(view.find('#group-time-zone').exists()).toBe(true)
    const labels = view
      .get('[role="toolbar"]')
      .findAll('button')
      .map((b) => b.text())
    expect(labels).toEqual(['Back', 'Cancel', 'Save changes'])

    await buttonByText(view, 'Cancel').trigger('click')
    expect(view.get('h1').text()).toBe('Flat 12')
    expect(view.find('#group-name').exists()).toBe(false)
  })

  it('puts the add-member field right under the members while editing', async () => {
    const view = await mountView()
    await buttonByText(view, 'Edit group').trigger('click')

    expect(view.find('#new-member-name').exists()).toBe(true)
    expect(view.find('section.rounded-lg.border form').exists()).toBe(false)
  })
})
