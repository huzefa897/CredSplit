import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import MemberList from '@/features/groups/components/MemberList.vue'
import { testMember, testOwnerMember } from '@/test/mocks/groupService'

const inactive = { ...testMember, id: 'm-jo', name: 'Jo', isActive: false }

function mountList(props = {}) {
  return mount(MemberList, {
    props: { members: [testOwnerMember, testMember, inactive], ...props },
    attachTo: document.body,
  })
}

const clickDialog = (text: string) =>
  [...document.body.querySelectorAll('[role="alertdialog"] button')]
    .find((b) => b.textContent?.trim() === text)!
    .dispatchEvent(new MouseEvent('click', { bubbles: true }))

describe('MemberList', () => {
  it('marks the owner and inactive members', () => {
    const list = mountList()

    expect(list.get('[data-member="Test Person"]').text()).toContain('Owner')
    expect(list.get('[data-member="Jo"]').text()).toContain('Inactive')
    expect(list.get('[data-member="Alex"]').text()).not.toContain('Inactive')
  })

  it("offers the owner's member a rename only", () => {
    const owner = mountList().get('[data-member="Test Person"]')

    expect(owner.find('[aria-label="Rename Test Person"]').exists()).toBe(true)
    expect(owner.find('[aria-label="Deactivate Test Person"]').exists()).toBe(false)
    expect(owner.find('[aria-label="Delete Test Person"]').exists()).toBe(false)
  })

  it('emits a rename with the trimmed new name', async () => {
    const list = mountList()
    await list.get('[aria-label="Rename Alex"]').trigger('click')
    await list.get('#rename-m-alex').setValue('  Alexander ')
    await list.get('[data-member="Alex"] form').trigger('submit')

    expect(list.emitted('rename')).toEqual([['m-alex', 'Alexander']])
  })

  it('emits nothing when the name is unchanged', async () => {
    const list = mountList()
    await list.get('[aria-label="Rename Alex"]').trigger('click')
    await list.get('[data-member="Alex"] form').trigger('submit')

    expect(list.emitted('rename')).toBeUndefined()
  })

  it('reactivates at once, but asks before deactivating or deleting', async () => {
    const list = mountList()
    await list.get('[aria-label="Reactivate Jo"]').trigger('click')
    expect(list.emitted('setActive')).toEqual([['m-jo', true]])

    await list.get('[aria-label="Deactivate Alex"]').trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Deactivate Alex?')
    expect(list.emitted('setActive')).toHaveLength(1)
    clickDialog('Deactivate member')
    expect(list.emitted('setActive')).toEqual([
      ['m-jo', true],
      ['m-alex', false],
    ])

    await list.get('[aria-label="Delete Alex"]').trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Delete Alex?')
    expect(list.emitted('remove')).toBeUndefined()
    clickDialog('Delete member')
    expect(list.emitted('remove')).toEqual([['m-alex']])
  })

  it('does nothing when the question is cancelled', async () => {
    const list = mountList()
    await list.get('[aria-label="Delete Alex"]').trigger('click')
    await flushPromises()
    clickDialog('Cancel')
    await flushPromises()

    expect(list.emitted('remove')).toBeUndefined()
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull()
  })

  it('shows rename, deactivate and delete as icons with names', () => {
    const row = mountList().get('[data-member="Alex"]')

    for (const name of ['Rename', 'Deactivate', 'Delete']) {
      const button = row.get(`[aria-label="${name} Alex"]`)
      expect(button.find('svg').exists()).toBe(true)
      expect(button.attributes('title')).toBe(`${name} Alex`)
      expect(button.text()).toBe('')
    }
  })

  it('is read-only for an archived group', () => {
    const list = mountList({ readonly: true })

    expect(list.findAll('button')).toHaveLength(0)
  })

  it('disables the buttons of the member being changed', () => {
    const list = mountList({ busyId: 'm-alex' })

    expect(list.get('[aria-label="Rename Alex"]').attributes('disabled')).toBeDefined()
    expect(list.get('[aria-label="Rename Jo"]').attributes('disabled')).toBeUndefined()
  })
})
