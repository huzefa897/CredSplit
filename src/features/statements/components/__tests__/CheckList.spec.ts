import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import CheckList from '@/features/statements/components/CheckList.vue'
import { testChecks, testReviewDetail } from '@/test/mocks/statementService'

describe('CheckList', () => {
  it('lists the five checks as passed', () => {
    const wrapper = mount(CheckList, { props: { checks: testChecks } })
    const items = wrapper.findAll('li')
    expect(items).toHaveLength(5)
    expect(items.every((li) => li.attributes('data-passed') === 'true')).toBe(true)
    expect(wrapper.findAll('[aria-label="Failed"]')).toHaveLength(0)
  })

  it('says which failed and why', () => {
    const wrapper = mount(CheckList, { props: { checks: testReviewDetail.checks } })
    const chain = wrapper.get('[data-check="balance_chain"]')
    expect(chain.attributes('data-passed')).toBe('false')
    expect(chain.text()).toContain('1 row(s) break the chain')
    expect(chain.find('[aria-label="Failed"]').exists()).toBe(true)
    expect(wrapper.get('[data-check="row_sanity"]').text()).not.toContain('ok')
  })
})
