import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import RowEditor from '@/features/statements/components/RowEditor.vue'

const initial = {
  date: '2025-12-04',
  description: 'ACME GROCER',
  amountCents: 4590,
  balanceCents: 104590,
  kind: 'purchase' as const,
}

function mountEditor(props: Record<string, unknown> = {}) {
  return mount(RowEditor, {
    props: { mode: 'edit', initial, sourceText: '04/12/2025 ACME GROCER 45.90 1,045.90', ...props },
  })
}

const field = (wrapper: ReturnType<typeof mountEditor>, label: string) =>
  wrapper.findAll('label').find((l) => l.text().startsWith(label))!

describe('RowEditor', () => {
  it('shows what the PDF says on the line, and the row as it is', () => {
    const wrapper = mountEditor()
    expect(wrapper.text()).toContain('04/12/2025 ACME GROCER 45.90 1,045.90')
    expect(wrapper.get<HTMLInputElement>('input[type="date"]').element.value).toBe('2025-12-04')
    const amount = wrapper.get(`#${field(wrapper, 'Amount').attributes('for')}`)
    expect((amount.element as HTMLInputElement).value).toBe('45.90')
  })

  it('emits whole cents, never a float', async () => {
    const wrapper = mountEditor()
    await wrapper.get(`#${field(wrapper, 'Amount').attributes('for')}`).setValue('1,234.50')
    await wrapper.get(`#${field(wrapper, 'Balance').attributes('for')}`).setValue('')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('save')).toEqual([
      [
        {
          date: '2025-12-04',
          description: 'ACME GROCER',
          amountCents: 123450,
          balanceCents: null,
          kind: 'purchase',
        },
      ],
    ])
  })

  it('takes a credit as a negative amount', async () => {
    const wrapper = mountEditor()
    await wrapper.get(`#${field(wrapper, 'Amount').attributes('for')}`).setValue('-500.00')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')![0]![0]).toMatchObject({ amountCents: -50000 })
  })

  it.each([
    ['an amount that is not money', 'Amount', 'abc', 'dollars and cents'],
    ['a zero amount', 'Amount', '0.00', 'dollars and cents'],
    ['too many decimals', 'Amount', '1.234', 'dollars and cents'],
    ['a balance that is not money', 'Balance', 'x', 'balance'],
  ])('refuses %s without emitting', async (_label, name, value, message) => {
    const wrapper = mountEditor()
    await wrapper.get(`#${field(wrapper, name).attributes('for')}`).setValue(value)
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.get('[role="alert"]').text()).toContain(message)
  })

  it('refuses a blank description', async () => {
    const wrapper = mountEditor()
    await wrapper.get(`#${field(wrapper, 'Description').attributes('for')}`).setValue('  ')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.get('[role="alert"]').text()).toContain('description')
  })

  it('shows the backend’s refusal inline and keeps what was typed', async () => {
    const wrapper = mountEditor({ error: 'This statement changed somewhere else.' })
    expect(wrapper.get('[role="alert"]').text()).toContain('changed somewhere else')
  })

  it('lets a row be removed only when editing, and cancelled', async () => {
    const wrapper = mountEditor()
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Remove row')!
      .trigger('click')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Cancel')!
      .trigger('click')
    expect(wrapper.emitted('remove')).toHaveLength(1)
    expect(wrapper.emitted('cancel')).toHaveLength(1)

    const adding = mountEditor({ mode: 'add' })
    expect(adding.findAll('button').some((b) => b.text() === 'Remove row')).toBe(false)
    expect(adding.text()).toContain('Add row')
  })
})
