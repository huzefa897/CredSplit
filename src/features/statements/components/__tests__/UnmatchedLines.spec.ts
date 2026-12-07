import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import UnmatchedLines from '@/features/statements/components/UnmatchedLines.vue'

const lines = [
  { page: 2, lineIndex: 7, text: '05/12/2025 05/12/2025 9001 SHOP 5.00 1,050.00' },
  { page: 3, lineIndex: 1, text: '09/12/2025 not a row we can read' },
]

describe('UnmatchedLines', () => {
  it('lists the PDF lines no row accounts for', () => {
    const wrapper = mount(UnmatchedLines, { props: { lines } })
    expect(wrapper.findAll('li')).toHaveLength(2)
    expect(wrapper.text()).toContain('05/12/2025 05/12/2025 9001 SHOP 5.00 1,050.00')
    expect(wrapper.text()).toContain('page 3')
  })

  it('opens an editor suggested from the line and emits the row bound to that line', async () => {
    const wrapper = mount(UnmatchedLines, { props: { lines } })
    await wrapper.get('[data-line="2:7"] button').trigger('click')

    expect(wrapper.get<HTMLInputElement>('input[type="date"]').element.value).toBe('2025-12-05')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('add')).toEqual([
      [
        {
          page: 2,
          lineIndex: 7,
          date: '2025-12-05',
          description: 'SHOP',
          amountCents: 500,
          balanceCents: 105000,
          kind: 'purchase',
        },
      ],
    ])
  })

  it('does not emit a row whose amount could not be read until it is typed', async () => {
    const wrapper = mount(UnmatchedLines, { props: { lines } })
    await wrapper.get('[data-line="3:1"] button').trigger('click')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('add')).toBeUndefined()
    expect(wrapper.find('form [role="alert"]').exists()).toBe(true)
  })
})
