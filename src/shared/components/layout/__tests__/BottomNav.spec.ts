import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it } from 'vitest'

import BottomNav from '@/shared/components/layout/BottomNav.vue'

const mounted: { unmount(): void }[] = []
afterEach(() => mounted.splice(0).forEach((w) => w.unmount()))

async function mountAt(path: string) {
  const stub = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: stub },
      { path: '/groups', name: 'groups', component: stub },
      { path: '/create', name: 'create-group', component: stub },
      { path: '/groups/:id', name: 'group', component: stub },
      { path: '/statements', name: 'statements', component: stub },
      { path: '/statements/:id', name: 'statement', component: stub },
      { path: '/account', name: 'account', component: stub },
    ],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(BottomNav, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  return Object.assign(wrapper, { router })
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

describe('BottomNav create button', () => {
  const create = (nav: Awaited<ReturnType<typeof mountAt>>) =>
    nav.get('button[aria-haspopup="true"]')

  it('sits in the middle of the bar, between the four pages', async () => {
    const nav = await mountAt('/')
    const labels = nav.findAll('li').map((li) => li.text())

    expect(labels).toEqual(['Home', 'Groups', 'Create', 'Statements', 'Account'])
    expect(create(nav).attributes('aria-expanded')).toBe('false')
    expect(create(nav).classes()).toContain('brand-shine')
    expect(nav.find('[role="menu"]').exists()).toBe(false)
  })

  it('opens a row of banks: ANZ to use, the rest greyed out as coming soon', async () => {
    const nav = await mountAt('/')
    await create(nav).trigger('click')

    expect(create(nav).attributes('aria-expanded')).toBe('true')
    const items = nav.findAll('[role="menuitem"]')
    expect(items[0]!.text()).toBe('ANZ')
    expect(items.slice(1).map((i) => i.text())).toEqual([
      expect.stringMatching(/^Commonwealth Bank\s*Coming soon$/),
      expect.stringMatching(/^Westpac\s*Coming soon$/),
      expect.stringMatching(/^NAB\s*Coming soon$/),
    ])
    expect(items[0]!.attributes('aria-disabled')).toBeUndefined()
    for (const item of items.slice(1)) expect(item.attributes('aria-disabled')).toBe('true')
  })

  it('centres the menu without a translate, which the rise-in animation would override', async () => {
    const nav = await mountAt('/')
    await create(nav).trigger('click')

    const classes = nav.get('[role="menu"]').classes()
    expect(classes).toEqual(expect.arrayContaining(['inset-x-0', 'mx-auto']))
    expect(classes.some((c) => c.includes('translate-x'))).toBe(false)
  })

  it('starts the journey with ANZ and closes the menu', async () => {
    const nav = await mountAt('/')
    await create(nav).trigger('click')
    await nav.get('[role="menuitem"]').trigger('click')
    await flushPromises()

    expect(nav.router.currentRoute.value.name).toBe('create-group')
    expect(nav.router.currentRoute.value.query.bank).toBe('anz')
    expect(nav.find('[role="menu"]').exists()).toBe(false)
  })

  it('does nothing for a bank that is coming soon', async () => {
    const nav = await mountAt('/')
    await create(nav).trigger('click')
    await nav.findAll('[role="menuitem"]')[1]!.trigger('click')
    await flushPromises()

    expect(nav.router.currentRoute.value.name).toBe('home')
    expect(nav.find('[role="menu"]').exists()).toBe(true)
  })

  it('closes with Escape and when another part of the page is pressed', async () => {
    const nav = await mountAt('/')
    await create(nav).trigger('click')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(nav.find('[role="menu"]').exists()).toBe(false)

    await create(nav).trigger('click')
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    await flushPromises()
    expect(nav.find('[role="menu"]').exists()).toBe(false)
  })
})
