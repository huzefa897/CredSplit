import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import KindReview from '@/features/statements/components/KindReview.vue'
import { testRows } from '@/test/mocks/statementService'

const rows = [
  { ...testRows[1]!, kind: 'refund' as const, kindNeedsReview: true },
  { ...testRows[0]!, id: 9, amountCents: -700, kind: 'refund' as const, kindNeedsReview: true },
]

describe('KindReview', () => {
  it('lists the rows whose kind was guessed, with the guess', () => {
    const wrapper = mount(KindReview, { props: { rows } })
    expect(wrapper.findAll('[data-kind-row]')).toHaveLength(2)
    expect(wrapper.get('[data-kind-row="2"]').text()).toContain('Confirm refund')
  })

  it('confirms one row or all of them', async () => {
    const wrapper = mount(KindReview, { props: { rows } })
    await wrapper.get('[data-kind-row="2"] button').trigger('click')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Confirm all')!
      .trigger('click')
    expect(wrapper.emitted('confirm')).toEqual([[[2]], [[2, 9]]])
  })

  it('emits the kind a person chooses instead', async () => {
    const wrapper = mount(KindReview, { props: { rows } })
    await wrapper.get('[data-kind-row="2"] select').setValue('payment')
    expect(wrapper.emitted('change')).toEqual([[2, 'payment']])
  })

  it('has no confirm-all for a single row', () => {
    const wrapper = mount(KindReview, { props: { rows: [rows[0]!] } })
    expect(wrapper.findAll('button').some((b) => b.text() === 'Confirm all')).toBe(false)
  })

  it('disables everything while a request is running', () => {
    const wrapper = mount(KindReview, { props: { rows, busy: true } })
    expect(wrapper.findAll('button').every((b) => b.attributes('disabled') !== undefined)).toBe(
      true,
    )
  })
})
