import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it } from 'vitest'

import AppLayout from '@/shared/layouts/AppLayout.vue'

async function mountLayout() {
  const stub = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['home', 'groups', 'statements', 'account'].map((name) => ({
      path: name === 'home' ? '/' : `/${name}`,
      name,
      component: stub,
    })),
  })
  await router.push('/')
  return mount(AppLayout, {
    slots: { default: '<p>Page content</p>' },
    global: { plugins: [router] },
  })
}

describe('AppLayout', () => {
  it('shows the page in a single column with the floating nav beside it', async () => {
    const layout = await mountLayout()

    expect(layout.get('main').text()).toBe('Page content')
    expect(layout.find('header').exists()).toBe(false)
    expect(layout.find('nav[aria-label="Main"]').exists()).toBe(true)
  })

  it('keeps the page clear of the floating bar and the device’s safe area', async () => {
    const layout = await mountLayout()
    const classes = layout.get('main').classes().join(' ')

    expect(classes).toMatch(/pb-\[?.*safe-area-inset-bottom/)
    expect(layout.get('main').classes()).toContain('mx-auto')
  })

  it('floats the bar above the content, centred, inset from the edges', async () => {
    const layout = await mountLayout()
    const bar = layout.get('[data-testid="bottom-nav"]')

    expect(bar.classes()).toEqual(expect.arrayContaining(['fixed', 'inset-x-0']))
    expect(bar.html()).toContain('safe-area-inset-bottom')
  })

  it('puts a page’s own bar where the nav is when it gives one', async () => {
    const stub = { template: '<div />' }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: stub }],
    })
    await router.push('/')
    const layout = mount(AppLayout, {
      slots: { default: '<p>Page</p>', bar: '<button>Pinned action</button>' },
      global: { plugins: [router] },
    })

    expect(layout.get('[data-testid="bottom-nav"]').text()).toContain('Pinned action')
    expect(layout.find('nav[aria-label="Main"]').exists()).toBe(false)
  })
})
