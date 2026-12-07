import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import RowTable from '@/features/statements/components/RowTable.vue'
import { testChecks, testRows } from '@/test/mocks/statementService'
import type { StatementCheck } from '@/features/statements/types/statement'

const failing: StatementCheck[] = testChecks.map((c) =>
  c.name === 'balance_chain' ? { ...c, passed: false, detail: 'broken', rowIds: [2] } : c,
)

function mountTable(props: Record<string, unknown> = {}) {
  return mount(RowTable, { props: { rows: testRows, checks: testChecks, ...props } })
}

describe('RowTable', () => {
  it('shows each row with its date, kind and money', () => {
    const wrapper = mountTable()
    const first = wrapper.get('[data-row="1"]')
    expect(first.text()).toContain('4 Dec 2025')
    expect(first.text()).toContain('ACME GROCER 0001 TESTVILLE')
    expect(first.text()).toContain('purchase')
    expect(first.text()).toContain('$45.90')
    expect(first.text()).toContain('$1,045.90')
    expect(wrapper.get('[data-row="2"]').text()).toContain('-$500.00')
  })

  it('highlights a row a check fails, says which check, and shows its PDF line', () => {
    const wrapper = mountTable({ checks: failing })
    expect(wrapper.get('[data-row="1"]').attributes('data-flagged')).toBeUndefined()
    const flagged = wrapper.get('[data-row="2"]')
    expect(flagged.attributes('data-flagged')).toBeDefined()
    expect(flagged.text()).toContain('Check failed: balance')
    expect(wrapper.get('[data-pdf-line="2"]').text()).toContain(testRows[1]!.sourceText)
    expect(wrapper.find('[data-pdf-line="1"]').exists()).toBe(false)
  })

  it('is read-only unless editable', () => {
    expect(mountTable().findAll('button')).toHaveLength(0)
    expect(mountTable({ editable: true }).findAll('button')).toHaveLength(2)
  })

  it('emits only the fields that changed', async () => {
    const wrapper = mountTable({ editable: true })
    await wrapper.get('button[aria-label="Edit ACME GROCER 0001 TESTVILLE"]').trigger('click')
    const amount = wrapper
      .findAll('label')
      .find((l) => l.text().startsWith('Amount'))!
      .attributes('for')!
    await wrapper.get(`#${amount}`).setValue('45.91')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('edit')).toEqual([[1, { amountCents: 4591 }]])
  })

  it('closes the editor without a request when nothing changed', async () => {
    const wrapper = mountTable({ editable: true })
    await wrapper.get('button[aria-label="Edit PAYMENT - THANK YOU"]').trigger('click')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('edit')).toBeUndefined()
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('emits a removal, and shows the backend’s refusal inside the editor', async () => {
    const wrapper = mountTable({ editable: true, error: 'This statement changed.' })
    await wrapper.get('button[aria-label="Edit PAYMENT - THANK YOU"]').trigger('click')
    expect(wrapper.get('form [role="alert"]').text()).toContain('This statement changed.')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Remove row')!
      .trigger('click')
    expect(wrapper.emitted('remove')).toEqual([[2]])
  })

  it('marks a row that was added from a PDF line', () => {
    const rows = [{ ...testRows[0]!, origin: 'added' as const }]
    expect(mountTable({ rows }).text()).toContain('(added)')
  })
})

describe('RowTable on a phone', () => {
  it('labels every cell so a row reads as a stacked card, with the header kept for screen readers', () => {
    const wrapper = mountTable({ editable: true })
    const cells = wrapper.get('[data-row="1"]').findAll('td')

    expect(cells.map((c) => c.attributes('data-label'))).toEqual([
      'Date',
      'Description',
      'Kind',
      'Amount',
      'Balance',
      'Actions',
    ])
    expect(wrapper.get('thead').classes()).toContain('max-md:sr-only')
    expect(wrapper.get('table').classes()).toContain('max-md:block')
  })

  it('marks a failed row with a glyph as well as colour', () => {
    const wrapper = mountTable({ checks: failing })
    expect(wrapper.find('[data-row="2"] p svg').exists()).toBe(true)
  })
})

describe('RowTable day groups and tags', () => {
  it('puts one day heading above each day’s rows', () => {
    const rows = [
      testRows[0]!,
      { ...testRows[1]!, id: 20, date: testRows[0]!.date },
      { ...testRows[1]!, id: 21, date: '2025-12-05' },
    ]
    const wrapper = mountTable({ rows })

    expect(wrapper.findAll('[data-day]')).toHaveLength(2)
  })

  it('tags a payment with a word, and leaves a plain purchase untagged', () => {
    const wrapper = mountTable({ rows: [testRows[0]!, { ...testRows[1]!, kind: 'payment' }] })

    expect(wrapper.get('[data-row="2"]').text()).toContain('payment')
    expect(wrapper.get('[data-row="2"] [data-label="Kind"]').classes()).not.toContain(
      'max-md:hidden',
    )
    expect(wrapper.get('[data-row="1"] [data-label="Kind"]').classes()).toContain('max-md:hidden')
  })

  it('shows a credit in the success colour', () => {
    const wrapper = mountTable()
    expect(wrapper.get('[data-row="2"] [data-label="Amount"]').classes()).toContain('text-success')
  })
})
