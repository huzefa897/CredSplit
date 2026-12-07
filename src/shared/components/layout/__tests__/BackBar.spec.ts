import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import BackBar from '@/shared/components/layout/BackBar.vue'

describe('BackBar', () => {
  it('shows the curved Back arrow first and emits back', async () => {
    const bar = mount(BackBar, { slots: { default: '<button>Other</button>' } })
    const buttons = bar.findAll('button')

    expect(buttons[0]!.text()).toBe('Back')
    expect(buttons[0]!.find('svg').exists()).toBe(true)
    expect(buttons[1]!.text()).toBe('Other')
    await buttons[0]!.trigger('click')
    expect(bar.emitted('back')).toHaveLength(1)
  })
})
