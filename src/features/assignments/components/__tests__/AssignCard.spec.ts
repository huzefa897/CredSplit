import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AssignCard from '@/features/assignments/components/AssignCard.vue'
import { useAssignmentsStore } from '@/features/assignments/stores/assignments'
import type { AssignedRow } from '@/features/assignments/types/assignment'
import { testAssignedRows, testCategories } from '@/test/mocks/assignmentService'

const people = [
  { id: 'm-1', name: 'Alex' },
  { id: 'm-2', name: 'Bea' },
]

function mountCard(row: AssignedRow, extra: Record<string, unknown> = {}) {
  return mount(AssignCard, {
    props: {
      row,
      participants: people,
      categories: testCategories,
      refundOf: null,
      hasPrevious: false,
      hasNext: true,
      ...extra,
    },
  })
}

const unassigned = testAssignedRows[0]!
const suggested = testAssignedRows[2]!

describe('AssignCard', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.spyOn(useAssignmentsStore(), 'previewSplit').mockResolvedValue({
      parts: [
        { memberId: 'm-1', shares: 2, amountCents: 3060 },
        { memberId: 'm-2', shares: 1, amountCents: 1530 },
      ],
      allocatedCents: 4590,
    })
  })
  afterEach(() => vi.useRealTimers())

  it('shows the date, description, amount, card and status', () => {
    const wrapper = mountCard(unassigned)
    expect(wrapper.text()).toContain('4 Dec 2025')
    expect(wrapper.text()).toContain('SHOP 1')
    expect(wrapper.get('p.font-mono').text()).toBe('$45.90')
    expect(wrapper.text()).toContain('••9001')
    expect(wrapper.text()).toContain('Unassigned')
    // Progress lives in the bar at the top; the card carries no counter of its own.
    expect(wrapper.text()).not.toMatch(/\d+ of \d+/)
  })

  it('shows a credit as negative', () => {
    expect(mountCard(testAssignedRows[3]!).get('p.font-mono').text()).toBe('-$25.00')
  })

  it('passes an assignment up', async () => {
    const wrapper = mountCard(unassigned)
    await wrapper.get('[aria-label="Assign to"] button').trigger('click')
    expect(wrapper.emitted('assign')).toEqual([[{ member: 'm-1' }]])
  })

  it('offers to accept a suggestion, drawn dashed with its word', async () => {
    const wrapper = mountCard(suggested)
    expect(wrapper.get('.face').classes()).toContain('border-dashed')
    expect(wrapper.text()).toContain('Suggested')
    expect(wrapper.text()).toContain('from the card’s default')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Accept suggestion')!
      .trigger('click')
    expect(wrapper.emitted('accept')).toHaveLength(1)
  })

  it('skips, brings a skipped one back and asks for a category', async () => {
    const wrapper = mountCard(unassigned)
    await wrapper
      .findAll('button')
      .find((b) => b.text().startsWith('Skip'))!
      .trigger('click')
    await wrapper
      .findAll('button')
      .find((b) => b.text().startsWith('Category'))!
      .trigger('click')
    expect(wrapper.emitted('skip')).toHaveLength(1)
    expect(wrapper.emitted('chooseCategory')).toHaveLength(1)
    const skipped = mountCard({ ...unassigned, status: 'skipped' })
    expect(skipped.text()).toContain('Skipped')
    await skipped
      .findAll('button')
      .find((b) => b.text() === 'Bring back')!
      .trigger('click')
    expect(skipped.emitted('unskip')).toHaveLength(1)
  })

  it('moves between cards with buttons', async () => {
    const wrapper = mountCard(unassigned)
    const button = (label: string) =>
      wrapper.findAll('button').find((b) => b.text().startsWith(label))!
    expect(button('Previous').attributes('disabled')).toBeDefined()
    await button('Next').trigger('click')
    expect(wrapper.emitted('next')).toHaveLength(1)
  })

  it('names the category and the owners', () => {
    const wrapper = mountCard({
      ...unassigned,
      status: 'assigned',
      categoryId: 'c-2',
      shares: [
        { memberId: 'm-1', shares: 9, amountCents: 4131 },
        { memberId: 'm-2', shares: 1, amountCents: 459 },
      ],
    })
    expect(wrapper.text()).toContain('Dining')
    expect(wrapper.text()).toContain('Alex 9 shares ($41.31), Bea 1 share ($4.59)')
  })

  it('offers a refund the owner and category of its purchase', async () => {
    const purchase: AssignedRow = {
      ...unassigned,
      status: 'assigned',
      categoryId: 'c-1',
      shares: [{ memberId: 'm-2', shares: 1, amountCents: 4590 }],
    }
    const wrapper = mountCard(testAssignedRows[3]!, { refundOf: purchase })
    expect(wrapper.get('[data-testid=refund-hint]').text()).toContain('SHOP 1')
    await wrapper.get('[data-testid=refund-hint] button').trigger('click')
    expect(wrapper.emitted('assign')).toEqual([[{ shares: { 'm-2': 1 } }, 'c-1']])
  })

  it('says so when the purchase of a refund is not assigned yet, and offers nothing', () => {
    const wrapper = mountCard(testAssignedRows[3]!, { refundOf: unassigned })
    expect(wrapper.get('[data-testid=refund-hint]').text()).toContain('isn’t assigned yet')
    expect(wrapper.find('[data-testid=refund-hint] button').exists()).toBe(false)
  })

  it('swipes left to skip and right to accept a suggestion', async () => {
    const wrapper = mountCard(suggested)
    const card = wrapper.get('[data-testid=assign-card]')
    const drag = async (from: number, to: number) => {
      await card.trigger('pointerdown', { clientX: from, clientY: 50 })
      await card.trigger('pointermove', { clientX: (from + to) / 2, clientY: 50 })
      await card.trigger('pointermove', { clientX: to, clientY: 50 })
      await card.trigger('pointerup', { clientX: to, clientY: 50 })
    }
    await drag(250, 60)
    expect(wrapper.emitted('skip')).toHaveLength(1)
    await drag(60, 250)
    expect(wrapper.emitted('accept')).toHaveLength(1)
  })

  it('swipes right on an unsuggested card to choose an owner', async () => {
    const wrapper = mountCard(unassigned)
    const card = wrapper.get('[data-testid=assign-card]')
    await card.trigger('pointerdown', { clientX: 60, clientY: 50 })
    await card.trigger('pointermove', { clientX: 150, clientY: 50 })
    await card.trigger('pointermove', { clientX: 250, clientY: 50 })
    await card.trigger('pointerup', { clientX: 250, clientY: 50 })
    // The sheet opens after the gesture has finished (its click included), not in the middle of it.
    expect(wrapper.emitted('chooseOwner')).toBeUndefined()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.emitted('chooseOwner')).toHaveLength(1)
  })

  it('flips the whole card to the split view and back', async () => {
    vi.useFakeTimers()
    const wrapper = mountCard(unassigned)
    const faces = () => wrapper.findAll('.face')
    expect(faces()).toHaveLength(1)
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Split by shares')!
      .trigger('click')
    expect(faces()).toHaveLength(2)
    expect(faces()[0]!.attributes('inert')).toBeDefined() // the front is out of reach
    expect(faces()[1]!.attributes('inert')).toBeUndefined()
    expect(faces()[1]!.text()).toContain('Member')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Back')!
      .trigger('click')
    expect(faces()[0]!.attributes('inert')).toBeUndefined()
    vi.advanceTimersByTime(600)
    await wrapper.vm.$nextTick()
    expect(faces()).toHaveLength(1)
    vi.useRealTimers()
  })

  it('shows the total shares and what they allocate', async () => {
    const wrapper = mountCard(unassigned)
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Split by shares')!
      .trigger('click')
    await wrapper.get('[aria-label="More shares for Alex"]').trigger('click')
    await wrapper.get('[aria-label="More shares for Alex"]').trigger('click')
    await wrapper.get('[aria-label="More shares for Bea"]').trigger('click')
    expect(wrapper.text()).toContain('3 shares total')
    await new Promise((resolve) => setTimeout(resolve, 200))
    await flushPromises()
    expect(wrapper.text()).toContain('$45.90 allocated')
  })
})
