import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it } from 'vitest'

import BottomNav from '@/components/layout/BottomNav.vue'

async function mountAt(path: string) {
  const stub = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: stub },
      { path: '/groups', name: 'groups', component: stub },
      { path: '/groups/:id', name: 'group', component: stub },
      { path: '/statements', name: 'statements', component: stub },
      { path: '/statements/:id', name: 'statement', component: stub },
      { path: '/account', name: 'account', component: stub },
    ],
  })
  await router.push(path)
  await router.isReady()
  return mount(BottomNav, { global: { plugins: [router] } })
}

describe('BottomNav', () => {
  it('is a labelled navigation with Home, Groups, Statements and Account, each with a word', async () => {
    const nav = await mountAt('/')

    expect(nav.get('nav').attributes('aria-label')).toBe('Main')
    const links = nav.findAll('a')
    expect(links.map((l) => l.text())).toEqual(['Home', 'Groups', 'Statements', 'Account'])
    expect(links.map((l) => l.attributes('href'))).toEqual([
      '/',
      '/groups',
      '/statements',
      '/account',
    ])
    // Every item carries an icon next to its word.
    for (const link of links) expect(link.find('svg').exists()).toBe(true)
  })

  it('marks the current page with aria-current and a non-colour marker', async () => {
    const nav = await mountAt('/statements')
    const current = nav.findAll('a[aria-current="page"]')

    expect(current).toHaveLength(1)
    expect(current[0]!.text()).toBe('Statements')
    expect(current[0]!.find('[data-marker]').exists()).toBe(true)
    expect(nav.findAll('[data-marker]')).toHaveLength(1)
  })

  it.each([
    ['/', 'Home'],
    ['/groups/g-1', 'Groups'],
    ['/statements/s-1', 'Statements'],
    ['/account', 'Account'],
  ])('at %s the current item is %s', async (path, label) => {
    const nav = await mountAt(path)
    expect(nav.get('a[aria-current="page"]').text()).toBe(label)
  })

  it('gives every item a 44px touch target', async () => {
    const nav = await mountAt('/')
    for (const link of nav.findAll('a')) expect(link.classes()).toContain('min-h-11')
  })
})
