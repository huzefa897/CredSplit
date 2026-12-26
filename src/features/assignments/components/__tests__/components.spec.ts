import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AssignStatusTag from '@/features/assignments/components/AssignStatusTag.vue'
import CategoryPicker from '@/features/assignments/components/CategoryPicker.vue'
import ProgressBar from '@/features/assignments/components/ProgressBar.vue'
import SavedIndicator from '@/features/assignments/components/SavedIndicator.vue'
import ShareControl from '@/features/assignments/components/ShareControl.vue'
import { useAssignmentsStore } from '@/features/assignments/stores/assignments'
import { testCategories } from '@/test/mocks/assignmentService'

const people = [
  { id: 'm-1', name: 'Alex' },
  { id: 'm-2', name: 'Bea' },
]

describe('ProgressBar', () => {
  it('says how many are assigned and names skipped and suggested separately', () => {
    const wrapper = mount(ProgressBar, {
      props: { progress: { total: 120, assigned: 84, suggested: 3, skipped: 9, unassigned: 24 } },
    })
    expect(wrapper.get('[data-testid=progress-text]').text()).toContain(
      '84 of 120 assigned, 9 skipped, 3 suggested',
    )
    const bar = wrapper.get('[role=progressbar]')
    expect(bar.attributes('aria-valuenow')).toBe('84')
    expect(bar.attributes('aria-valuemax')).toBe('120')
  })

  it('handles a statement with no rows', () => {
    const wrapper = mount(ProgressBar, {
      props: { progress: { total: 0, assigned: 0, suggested: 0, skipped: 0, unassigned: 0 } },
    })
    expect(wrapper.text()).toContain('0 of 0 assigned')
  })
})

describe('SavedIndicator', () => {
  it.each([
    ['saving', 'Saving'],
    ['saved', 'Saved'],
    ['error', 'Not saved'],
  ] as const)('says %s in words', (state, word) => {
    expect(mount(SavedIndicator, { props: { state } }).text()).toContain(word)
  })

  it('says nothing before the first change', () => {
    expect(mount(SavedIndicator, { props: { state: 'idle' } }).text()).toBe('')
  })
})

describe('AssignStatusTag', () => {
  it.each([
    ['unassigned', 'Unassigned'],
    ['suggested', 'Suggested'],
    ['assigned', 'Assigned'],
    ['skipped', 'Skipped'],
  ] as const)('shows %s with its word and a glyph', (status, word) => {
    const wrapper = mount(AssignStatusTag, { props: { status } })
    expect(wrapper.text()).toBe(word)
    expect(wrapper.find('svg').exists()).toBe(true)
  })

  it('draws a suggestion with a dashed outline', () => {
    expect(mount(AssignStatusTag, { props: { status: 'suggested' } }).classes()).toContain(
      'border-dashed',
    )
  })
})

describe('CategoryPicker', () => {
  const many = [
    ...testCategories.slice(0, 2),
    { ...testCategories[0]!, id: 'c-3', name: 'Travel' },
    { ...testCategories[0]!, id: 'c-4', name: 'Health' },
    { ...testCategories[0]!, id: 'c-5', name: 'Other' },
  ]

  it('lists a few categories, marks the chosen one and clears it when tapped again', async () => {
    const wrapper = mount(CategoryPicker, {
      props: { categories: testCategories.slice(0, 2), selectedId: 'c-2', heading: 'Category' },
    })
    const buttons = wrapper.findAll('button')
    expect(wrapper.get('h3').text()).toBe('Category')
    expect(buttons.map((b) => b.text())).toEqual(['Manage categories', 'Groceries', 'Dining'])
    expect(buttons[2]!.attributes('aria-pressed')).toBe('true')
    await buttons[1]!.trigger('click')
    await buttons[2]!.trigger('click') // the chosen one again clears it
    await buttons[0]!.trigger('click')
    expect(wrapper.emitted('select')).toEqual([['c-1'], [null]])
    expect(wrapper.emitted('manage')).toHaveLength(1)
  })

  it('shows three, then See more opens the rest', async () => {
    const wrapper = mount(CategoryPicker, { props: { categories: many, selectedId: null } })
    const labels = () => wrapper.findAll('li button').map((b) => b.text())
    expect(labels()).toEqual(['Groceries', 'Dining', 'Travel', 'See more'])
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'See more')!
      .trigger('click')
    expect(labels()).toEqual(['Groceries', 'Dining', 'Travel', 'Health', 'Other'])
  })

  it('starts open when the chosen category is one of the hidden ones', () => {
    const wrapper = mount(CategoryPicker, { props: { categories: many, selectedId: 'c-5' } })
    expect(wrapper.text()).toContain('Other')
    expect(wrapper.text()).not.toContain('See more')
  })
})

describe('ShareControl', () => {
  // The split table's amounts come from the backend (the store asks it); fake that answer.
  const dinner = {
    parts: [
      { memberId: 'm-1', shares: 9, amountCents: 12600 },
      { memberId: 'm-2', shares: 1, amountCents: 1400 },
    ],
    allocatedCents: 14000,
  }
  let ask: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    ask = vi.spyOn(useAssignmentsStore(), 'previewSplit').mockResolvedValue(dinner)
  })
  afterEach(() => vi.useRealTimers())
  const settle = async () => {
    await vi.advanceTimersByTimeAsync(200)
    await flushPromises()
  }
  const mountIt = (current: { memberId: string; shares: number; amountCents: number }[] = []) =>
    mount(ShareControl, { props: { participants: people, amountCents: 14000, current } })

  it('assigns one person alone or everyone with Combined', async () => {
    const wrapper = mountIt()
    const buttons = wrapper.findAll('[aria-label="Assign to"] button')
    expect(buttons.map((b) => b.text())).toEqual(['Alex', 'Bea', 'Combined'])
    await buttons[1]!.trigger('click')
    await buttons[2]!.trigger('click')
    expect(wrapper.emitted('assign')).toEqual([[{ member: 'm-2' }], [{ combined: true }]])
  })

  it('marks the current owner', () => {
    const wrapper = mountIt([{ memberId: 'm-1', shares: 1, amountCents: 14000 }])
    const pressed = wrapper.findAll('[aria-pressed=true]').map((b) => b.text())
    expect(pressed).toEqual(['Alex'])
    const combined = mountIt([
      { memberId: 'm-1', shares: 1, amountCents: 7000 },
      { memberId: 'm-2', shares: 1, amountCents: 7000 },
    ])
    expect(combined.findAll('[aria-pressed=true]').map((b) => b.text())).toEqual(['Combined'])
  })

  it('has no Combined button for a statement with one participant', () => {
    const wrapper = mount(ShareControl, {
      props: { participants: [people[0]!], amountCents: 100, current: [] },
    })
    expect(wrapper.text()).not.toContain('Combined')
    expect(wrapper.text()).not.toContain('Split by shares')
  })

  it('splits by shares with a live preview, the dinner example', async () => {
    const wrapper = mountIt()
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Split by shares')!
      .trigger('click')
    for (let i = 0; i < 9; i++)
      await wrapper.get('[aria-label="More shares for Alex"]').trigger('click')
    await wrapper.get('[aria-label="More shares for Bea"]').trigger('click')
    expect(wrapper.get('[data-testid=shares-m-1]').text()).toBe('9')
    await settle()
    expect(ask).toHaveBeenLastCalledWith(14000, { shares: { 'm-1': 9, 'm-2': 1 } })
    expect(wrapper.text()).toContain('$126.00')
    expect(wrapper.text()).toContain('$14.00')
    expect(wrapper.text()).toContain('$140.00 allocated')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('assign')).toEqual([[{ shares: { 'm-1': 9, 'm-2': 1 } }]])
  })

  it('keeps Apply off at zero shares without an alert, and refuses more than 100 in all', async () => {
    const wrapper = mountIt()
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Split by shares')!
      .trigger('click')
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(wrapper.get('form button[type=submit]').attributes('disabled')).toBeDefined()
    for (let i = 0; i < 101; i++)
      await wrapper.get('[aria-label="More shares for Alex"]').trigger('click')
    expect(wrapper.get('[role=alert]').text()).toContain('at most 100')
    expect(wrapper.get('form button[type=submit]').attributes('disabled')).toBeDefined()
  })

  it('asks once after the last tap, not on every tap', async () => {
    const wrapper = mountIt()
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Split by shares')!
      .trigger('click')
    for (let i = 0; i < 4; i++)
      await wrapper.get('[aria-label="More shares for Alex"]').trigger('click')
    await settle()
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('leaves the amounts blank when the backend cannot answer, and still applies', async () => {
    ask.mockRejectedValue(new Error('offline'))
    const wrapper = mountIt()
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Split by shares')!
      .trigger('click')
    await wrapper.get('[aria-label="More shares for Alex"]').trigger('click')
    await settle()
    expect(wrapper.text()).toContain('— allocated')
    expect(wrapper.get('form button[type=submit]').attributes('disabled')).toBeUndefined()
  })

  it('starts the split from what is already held', async () => {
    const wrapper = mountIt([
      { memberId: 'm-1', shares: 3, amountCents: 8400 },
      { memberId: 'm-2', shares: 2, amountCents: 5600 },
    ])
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Split by shares')!
      .trigger('click')
    expect(wrapper.get('[data-testid=shares-m-1]').text()).toBe('3')
    expect(wrapper.get('[data-testid=shares-m-2]').text()).toBe('2')
  })
})
