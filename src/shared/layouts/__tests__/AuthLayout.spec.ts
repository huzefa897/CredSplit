import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import AuthLayout from '@/shared/layouts/AuthLayout.vue'

describe('AuthLayout', () => {
  it('centres one glass card under the app mark, on the app’s own background', () => {
    const layout = mount(AuthLayout, { slots: { default: '<p>Sign in</p>' } })

    expect(layout.get('section').text()).toBe('Sign in')
    expect(layout.get('section').classes()).toEqual(expect.arrayContaining(['glass', 'max-w-md']))
    expect(layout.get('main').classes()).not.toContain('bg-muted')
    expect(layout.find('main svg').exists()).toBe(true)
  })
})
