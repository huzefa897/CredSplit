import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import GroupList from '@/features/groups/components/GroupList.vue'
import { testGroup } from '@/test/mocks/groupService'

describe('GroupList', () => {
  it('shows each group with its active member count', () => {
    const list = mount(GroupList, {
      props: {
        groups: [testGroup, { ...testGroup, id: 'g-2', name: 'Solo', activeMemberCount: 1 }],
      },
    })

    expect(list.text()).toContain('Flat 12')
    expect(list.text()).toContain('2 active members')
    expect(list.text()).toContain('1 active member')
    expect(list.text()).not.toContain('1 active members')
  })

  it('emits the id of the group that was opened', async () => {
    const list = mount(GroupList, { props: { groups: [testGroup] } })
    await list.get('button').trigger('click')

    expect(list.emitted('open')).toEqual([['g-1']])
  })
})
