import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import CardList from '@/features/groups/components/CardList.vue'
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

  it('marks a card nobody has confirmed with a dashed amber outline, a glyph and words', () => {
    const wrapper = mount(CardList, {
      props: {
        members,
        cards: [testCard, { ...testCard, id: 'c-2', last4: '9002', confirmed: true }],
      },
    })
    const [open, confirmed] = wrapper.findAll('li')

    expect(open!.attributes('data-unconfirmed')).toBeDefined()
    expect(open!.classes()).toEqual(expect.arrayContaining(['border-dashed', 'border-warning']))
    expect(open!.text()).toContain('Not confirmed')
    expect(open!.find('svg').exists()).toBe(true)
    expect(confirmed!.attributes('data-unconfirmed')).toBeUndefined()
    expect(confirmed!.text()).not.toContain('Not confirmed')
  })
})
