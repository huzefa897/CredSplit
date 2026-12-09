import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import AssignmentList from '@/features/assignments/components/AssignmentList.vue'
import BulkBar from '@/features/assignments/components/BulkBar.vue'
import FilterBar from '@/features/assignments/components/FilterBar.vue'
import { testAssignedRows, testCategories } from '@/test/mocks/assignmentService'

const people = [
  { id: 'm-1', name: 'Alex' },
  { id: 'm-2', name: 'Bea' },
]

describe('AssignmentList', () => {
  const mountList = (extra: Record<string, unknown> = {}) =>
    mount(AssignmentList, {
      props: {
        rows: testAssignedRows,
        selected: new Set<number>(),
        participants: people,
        categories: testCategories,
        hiddenCount: 0,
        ...extra,
      },
    })

  it('shows each transaction with its amount, status and owner', () => {
    const wrapper = mountList()
    expect(wrapper.findAll('li')).toHaveLength(4)
    const suggested = wrapper.get('[data-testid=row-3]')
    expect(suggested.text()).toContain('SHOP 3')
    expect(suggested.text()).toContain('$4.50')
    expect(suggested.text()).toContain('Suggested')
    expect(suggested.text()).toContain('Alex')
  })

  it('opens a row from its text, but not from its tick box', async () => {
    const wrapper = mountList()
    await wrapper.get('[aria-label="Select SHOP 2"]').trigger('click')
    expect(wrapper.emitted('edit')).toBeUndefined()
    await wrapper.get('[aria-label="Edit SHOP 2"]').trigger('keydown.enter')
    expect(wrapper.emitted('edit')).toEqual([[2]])
  })

  it('ticks a row, telling whether shift was held', async () => {
    const wrapper = mountList()
    await wrapper.get('[aria-label="Select SHOP 2"]').trigger('click')
    await wrapper.get('[aria-label="Select SHOP 4"]').trigger('click', { shiftKey: true })
    expect(wrapper.emitted('toggle')).toEqual([
      [2, false],
      [4, true],
    ])
  })

  it('reflects what is selected', () => {
    const wrapper = mountList({ selected: new Set([1]) })
    expect((wrapper.get('[aria-label="Select SHOP 1"]').element as HTMLInputElement).checked).toBe(
      true,
    )
    expect((wrapper.get('[aria-label="Select SHOP 2"]').element as HTMLInputElement).checked).toBe(
      false,
    )
  })

  it('opens one row to edit and shows more on request', async () => {
    const wrapper = mountList({ hiddenCount: 40 })
    await wrapper.get('[aria-label="Edit SHOP 2"]').trigger('click')
    expect(wrapper.emitted('edit')).toEqual([[2]])
    await wrapper
      .findAll('button')
      .find((b) => b.text().startsWith('Show more'))!
      .trigger('click')
    expect(wrapper.emitted('showMore')).toHaveLength(1)
    expect(wrapper.text()).toContain('40 more')
  })

  it('lists a card payment as not split: no tick box, not editable', async () => {
    const payment = { ...testAssignedRows[0]!, id: 9, kind: 'payment', description: 'PAYMENT' }
    const wrapper = mountList({ rows: [payment, ...testAssignedRows] })
    const row = wrapper.get('[data-testid=row-9]')
    expect(row.text()).toContain('Payment, not split')
    expect(row.find('input[type=checkbox]').exists()).toBe(false)
    expect(row.find('[role=button]').exists()).toBe(false)
  })

  it('says when nothing matches', () => {
    expect(mountList({ rows: [] }).get('[data-testid=list-empty]').text()).toContain(
      'No transactions match',
    )
  })
})

describe('BulkBar', () => {
  it('says how many are selected and offers each action', async () => {
    const wrapper = mount(BulkBar, { props: { count: 3, matching: 10 } })
    expect(wrapper.text()).toContain('3 selected')
    for (const label of ['Assign…', 'Category…', 'Skip', 'Select all 10', 'Clear']) {
      await wrapper
        .findAll('button')
        .find((b) => b.text() === label || b.attributes('aria-label') === label)!
        .trigger('click')
    }
    expect(Object.keys(wrapper.emitted())).toEqual(
      expect.arrayContaining(['assign', 'category', 'skip', 'selectAll', 'clear']),
    )
  })

  it('is there before anything is ticked, with every action disabled', () => {
    const wrapper = mount(BulkBar, { props: { count: 0, matching: 10 } })
    expect(wrapper.text()).toContain('0 selected')
    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(5)
    for (const b of buttons.filter((b) => b.text() !== 'Select all 10'))
      expect(b.attributes('disabled')).toBeDefined()
  })
})

describe('FilterBar', () => {
  const mountBar = (filters = {}) =>
    mount(FilterBar, {
      props: { filters, cards: ['9001', '9002'], categories: testCategories.slice(0, 2) },
    })
  const last = (wrapper: ReturnType<typeof mountBar>) => wrapper.emitted('change')!.slice(-1)[0]![0]

  it('searches after a pause, not on every key', async () => {
    vi.useFakeTimers()
    const wrapper = mountBar()
    await wrapper.get('#filter-q').setValue('caf')
    await wrapper.get('#filter-q').setValue('cafe')
    expect(wrapper.emitted('change')).toBeUndefined()
    vi.advanceTimersByTime(250)
    expect(wrapper.emitted('change')).toEqual([[{ q: 'cafe' }]])
    vi.useRealTimers()
  })

  it('toggles statuses', async () => {
    const wrapper = mountBar()
    await wrapper.get('[aria-expanded]').trigger('click')
    await flushPromises()
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Skipped')!
      .trigger('click')
    expect(last(wrapper)).toEqual({ status: ['skipped'] })
    await wrapper.setProps({ filters: { status: ['skipped'] } })
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Skipped')!
      .trigger('click')
    expect(last(wrapper)).toEqual({})
  })

  it('filters by card, category, amounts and dates', async () => {
    const wrapper = mountBar()
    await wrapper.get('[aria-expanded]').trigger('click')
    await flushPromises()
    const selects = wrapper.findAll('select')
    await selects[0]!.setValue('9002')
    expect(last(wrapper)).toEqual({ card: '9002' })
    await selects[1]!.setValue('none')
    expect(last(wrapper)).toEqual({ category: 'none' })
    const [min, max] = wrapper.findAll('input.font-mono')
    await min!.setValue('12.50')
    await min!.trigger('change')
    expect(last(wrapper)).toEqual({ minAmountCents: 1250 })
    await max!.setValue('abc')
    await max!.trigger('change')
    expect(wrapper.get('[role=alert]').text()).toContain('such as 12.50')
    const [from] = wrapper.findAll('input[type=date]')
    await from!.setValue('2025-12-01')
    expect(last(wrapper)).toEqual({ from: '2025-12-01' })
  })

  it('clears every filter', async () => {
    const wrapper = mountBar({ q: 'x', card: '9001' })
    await wrapper.get('[aria-expanded]').trigger('click')
    await flushPromises()
    await wrapper.get('[aria-label="Clear filters"]').trigger('click')
    expect(last(wrapper)).toEqual({})
  })
})
