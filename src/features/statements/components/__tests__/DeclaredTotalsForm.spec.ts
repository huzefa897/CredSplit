import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import DeclaredTotalsForm from '@/features/statements/components/DeclaredTotalsForm.vue'

describe('DeclaredTotalsForm', () => {
  it('asks only for the totals that could not be read', () => {
    const wrapper = mount(DeclaredTotalsForm, { props: { missing: ['debits'] } })
    expect(wrapper.findAll('input')).toHaveLength(1)
    expect(wrapper.text()).toContain('Purchases, cash advances & other debits')
  })

  it('emits whole cents for each', async () => {
    const wrapper = mount(DeclaredTotalsForm, { props: { missing: ['debits', 'interest'] } })
    await wrapper.get('#total-debits').setValue('1,234.50')
    await wrapper.get('#total-interest').setValue('0')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toEqual([[{ debits: 123450, interest: 0 }]])
  })

  it('refuses a total that is not money, or negative', async () => {
    const wrapper = mount(DeclaredTotalsForm, { props: { missing: ['debits'] } })
    await wrapper.get('#total-debits').setValue('-5')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.get('[role="alert"]').text()).toContain('dollars and cents')
  })

  it('shows the backend’s refusal', () => {
    const wrapper = mount(DeclaredTotalsForm, { props: { missing: ['debits'], error: 'Stale.' } })
    expect(wrapper.get('[role="alert"]').text()).toBe('Stale.')
  })
})
