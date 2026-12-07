import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import StatementStatusTag from '@/features/statements/components/StatementStatusTag.vue'

describe('StatementStatusTag', () => {
  it.each([
    ['in_review', 'In review'],
    ['verified', 'Verified'],
    ['assigning', 'Assigning'],
    ['finalised', 'Finalised'],
  ] as const)('says %s in words and with a glyph', (status, word) => {
    const tag = mount(StatementStatusTag, { props: { status } })

    expect(tag.text()).toBe(word)
    expect(tag.find('svg').exists()).toBe(true)
    expect(tag.find('svg').attributes('aria-hidden')).toBe('true')
  })

  it('draws attention to a statement in review with the warning colour', () => {
    const tag = mount(StatementStatusTag, { props: { status: 'in_review' } })
    expect(tag.classes().join(' ')).toContain('text-warning')
  })
})
