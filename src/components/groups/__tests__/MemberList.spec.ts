import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import MemberList from '@/components/groups/MemberList.vue'
import { testMember, testOwnerMember } from '@/test/mocks/groupService'

const inactive = { ...testMember, id: 'm-jo', name: 'Jo', isActive: false }

function mountList(props = {}) {
  return mount(MemberList, {
    props: { members: [testOwnerMember, testMember, inactive], ...props },
    attachTo: document.body,
  })
}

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

  it('emits deactivate, reactivate and delete', async () => {
    const list = mountList()
    await list.get('[aria-label="Deactivate Alex"]').trigger('click')
    await list.get('[aria-label="Reactivate Jo"]').trigger('click')
    await list.get('[aria-label="Delete Alex"]').trigger('click')

    expect(list.emitted('setActive')).toEqual([
      ['m-alex', false],
      ['m-jo', true],
    ])
    expect(list.emitted('remove')).toEqual([['m-alex']])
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
