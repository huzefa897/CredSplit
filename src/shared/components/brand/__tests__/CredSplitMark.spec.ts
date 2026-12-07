import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import CredSplitMark from '@/shared/components/brand/CredSplitMark.vue'

describe('CredSplitMark', () => {
  it('is a decorative mark made of two card halves', () => {
    const mark = mount(CredSplitMark)

    expect(mark.get('svg').attributes('aria-hidden')).toBe('true')
    expect(mark.findAll('path')).toHaveLength(2)
  })
})
