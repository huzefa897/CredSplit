import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import CorrectionLog from '@/features/statements/components/CorrectionLog.vue'
import NewCardsPrompt from '@/features/statements/components/NewCardsPrompt.vue'
import ParticipantPicker from '@/features/statements/components/ParticipantPicker.vue'
import StatementList from '@/features/statements/components/StatementList.vue'
import StatementSummary from '@/features/statements/components/StatementSummary.vue'
import UploadHistory from '@/features/statements/components/UploadHistory.vue'
import { testCard, testMember, testOwnerMember } from '@/test/mocks/groupService'
import { testAttempt, testRows, testStatement } from '@/test/mocks/statementService'

const inactive = { ...testMember, id: 'm-sam', name: 'Sam', isActive: false }

describe('ParticipantPicker', () => {
  it('ticks the active members and saves them', async () => {
    const wrapper = mount(ParticipantPicker, {
      props: { members: [testOwnerMember, testMember, inactive], selectedIds: [] },
    })

    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('save')![0]).toEqual([['m-owner', 'm-alex']])
  })

  it('starts from the saved people when there are some', async () => {
    const wrapper = mount(ParticipantPicker, {
      props: { members: [testOwnerMember, testMember], selectedIds: ['m-alex'] },
    })

    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('save')![0]).toEqual([['m-alex']])
  })

  it('needs at least one person', async () => {
    const wrapper = mount(ParticipantPicker, {
      props: { members: [testOwnerMember], selectedIds: [] },
    })
    await wrapper.get('input[type="checkbox"]').setValue(false)

    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.get('[role="alert"]').text()).toContain('at least one')
  })
})

describe('NewCardsPrompt', () => {
  const props = { cards: [testCard], members: [testOwnerMember, testMember] }

  it('saves a card as shared by everyone', async () => {
    const wrapper = mount(NewCardsPrompt, { props })
    await wrapper.get('select').setValue('combined')

    await wrapper.findAll('button')[0]!.trigger('click')

    expect(wrapper.emitted('save')![0]).toEqual([
      'c-1',
      { default: 'combined', defaultMemberId: null },
    ])
  })

  it('saves a card as one member’s own', async () => {
    const wrapper = mount(NewCardsPrompt, { props })
    await wrapper.get('select').setValue('m-alex')

    await wrapper.findAll('button')[0]!.trigger('click')

    expect(wrapper.emitted('save')![0]).toEqual([
      'c-1',
      { default: 'member', defaultMemberId: 'm-alex' },
    ])
  })

  it('skipping means ask each time', async () => {
    const wrapper = mount(NewCardsPrompt, { props })
    await wrapper.get('select').setValue('combined')

    await wrapper.findAll('button')[1]!.trigger('click')

    expect(wrapper.emitted('save')![0]).toEqual(['c-1', { default: 'ask', defaultMemberId: null }])
  })
})

describe('StatementList', () => {
  it('lists statements and opens one', async () => {
    const wrapper = mount(StatementList, { props: { statements: [testStatement] } })

    expect(wrapper.text()).toContain('transactions')
    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('open')![0]).toEqual([testStatement.id])
  })
})

describe('UploadHistory', () => {
  it('shows each attempt’s file and result', () => {
    const wrapper = mount(UploadHistory, { props: { attempts: [testAttempt] } })

    expect(wrapper.text()).toContain('december.pdf')
    expect(wrapper.text()).toContain('Verified')
  })
})

describe('CorrectionLog', () => {
  it('says what was done and by whom', () => {
    const wrapper = mount(CorrectionLog, {
      props: {
        corrections: [
          {
            id: 1,
            rowId: 1,
            action: 'edit',
            field: 'amountCents',
            before: 1,
            after: 2,
            actorName: 'Alex',
            at: '2026-12-06T00:00:00Z',
          },
        ],
      },
    })

    expect(wrapper.text()).toContain('Edited')
    expect(wrapper.text()).toContain('Alex')
  })
})

describe('StatementSummary', () => {
  it('totals purchases and payments by kind', () => {
    const wrapper = mount(StatementSummary, { props: { rows: testRows } })

    expect(wrapper.text()).toContain('$45.90')
    expect(wrapper.text()).toContain('500.00')
  })
})
