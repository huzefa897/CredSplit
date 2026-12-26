import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import StatementEntryList from '@/features/statements/components/StatementEntryList.vue'
import { testStatement } from '@/test/mocks/statementService'

const entries = [
  { statement: testStatement, groupName: 'Flat 12' },
  {
    statement: { ...testStatement, id: 's-2', status: 'in_review' as const, accountLast4: null },
    groupName: 'Holiday house',
  },
]

describe('StatementEntryList', () => {
  it('names the group, the period, the card and the status of each statement', () => {
    const list = mount(StatementEntryList, { props: { entries } })
    const items = list.findAll('li')

    expect(items).toHaveLength(2)
    expect(items[0]!.text()).toContain('Flat 12')
    expect(items[0]!.text()).toContain('4 Dec 2025')
    expect(items[0]!.text()).toContain('••9000')
    expect(items[0]!.text()).toContain('Verified')
    expect(items[1]!.text()).toContain('Holiday house')
    expect(items[1]!.text()).toContain('In review')
  })

  it('opens a statement by its id', async () => {
    const list = mount(StatementEntryList, { props: { entries } })
    await list.findAll('button')[1]!.trigger('click')

    expect(list.emitted('open')).toEqual([['s-2']])
  })

  it('makes every row a 44px touch target', () => {
    const list = mount(StatementEntryList, { props: { entries } })
    for (const button of list.findAll('button')) expect(button.classes()).toContain('min-h-11')
  })

  it('opens the per-person totals for a statement being split, and has no By person button', async () => {
    const splitting = [
      {
        statement: { ...testStatement, id: 's-3', status: 'assigning' as const },
        groupName: 'Flat 12',
      },
      ...entries,
    ]
    const list = mount(StatementEntryList, { props: { entries: splitting } })
    expect(list.findAll('button').filter((b) => b.text() === 'By person')).toHaveLength(0)
    await list.findAll('button')[0]!.trigger('click')
    expect(list.emitted('people')).toEqual([['s-3']])
    expect(list.emitted('open')).toBeUndefined()
  })

  it('opens the per-person totals, not the journey, once every transaction is assigned', async () => {
    const done = [
      {
        statement: { ...testStatement, status: 'assigning' as const, assignmentComplete: true },
        groupName: 'Flat 12',
      },
    ]
    const list = mount(StatementEntryList, { props: { entries: done } })
    expect(list.findAll('button').filter((b) => b.text() === 'By person')).toHaveLength(0)
    await list.findAll('button')[0]!.trigger('click')
    expect(list.emitted('people')).toEqual([[testStatement.id]])
    expect(list.emitted('open')).toBeUndefined()
  })
})
