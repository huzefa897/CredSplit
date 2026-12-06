import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import CardList from '@/components/groups/CardList.vue'
import { testCard, testMember, testOwnerMember } from '@/test/mocks/groupService'

const members = [testOwnerMember, testMember]

describe('CardList', () => {
  it('says what each card is for', () => {
    const wrapper = mount(CardList, {
      props: {
        members,
        cards: [
          testCard,
          { ...testCard, id: 'c-2', last4: '9002', default: 'combined' },
          { ...testCard, id: 'c-3', last4: '9003', default: 'member', defaultMemberId: 'm-alex' },
        ],
      },
    })

    const text = wrapper.text()
    expect(text).toContain('••9001')
    expect(text).toContain('Ask each time')
    expect(text).toContain('Shared by everyone')
    expect(text).toContain('Alex’s own')
  })
})
