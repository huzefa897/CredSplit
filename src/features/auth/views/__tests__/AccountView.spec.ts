import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/shared/services/apiError'
import { authService } from '@/features/auth/services/auth.service'
import { meService } from '@/features/auth/services/me.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetMeService, testMe } from '@/test/mocks/meService'
import AccountView from '@/features/auth/views/AccountView.vue'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/auth/services/me.service', () => import('@/test/mocks/meService'))

const mounted: { unmount(): void }[] = []

async function mountView() {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'account', force: true })
  const view = mount(AccountView, { global: { plugins: [pinia, router] } })
  mounted.push(view)
  return view
}

afterEach(() => mounted.splice(0).forEach((view) => view.unmount()))

beforeEach(() => {
  resetAuthService()
  resetMeService()
})

describe('AccountView', () => {
  it('shows a skeleton while the account loads', async () => {
    vi.mocked(meService.getMe).mockReturnValue(new Promise(() => {}))
    const view = await mountView()
    await flushPromises()

    expect(view.get('[role="status"]').text()).toBe('Loading your account…')
  })

  it('shows who the backend says is signed in', async () => {
    const view = await mountView()
    await flushPromises()

    expect(view.get('h1').text()).toBe('Account')
    expect(view.text()).toContain(testMe.email)
    expect(view.text()).toContain(testMe.name)
  })

  it('shows a failure as an error with a retry, never as an empty account', async () => {
    vi.mocked(meService.getMe).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountView()
    await flushPromises()

    expect(view.get('[role="alert"]').text()).toContain("Couldn't reach the server")
    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()

    expect(view.find('[role="alert"]').exists()).toBe(false)
    expect(view.text()).toContain(testMe.email)
  })

  it('logs out and returns to login', async () => {
    const view = await mountView()
    await flushPromises()

    const logout = view.findAll('button').find((b) => b.text() === 'Log out')!
    await logout.trigger('click')
    await flushPromises()

    expect(authService.logout).toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('login')
  })
})

describe('AccountView theme', () => {
  it('lets me choose light, dark or the system theme', async () => {
    const view = await mountView()
    await flushPromises()

    const group = view.get('[role="radiogroup"]')
    expect(group.findAll('[role="radio"]').map((r) => r.text())).toEqual([
      'System',
      'Light',
      'Dark',
    ])

    await group.findAll('[role="radio"]')[2]!.trigger('click')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(group.findAll('[role="radio"]')[2]!.attributes('aria-checked')).toBe('true')

    await group.findAll('[role="radio"]')[1]!.trigger('click')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('moves the choice with the arrow keys and keeps one tab stop', async () => {
    const view = await mountView()
    await flushPromises()

    const radios = () => view.get('[role="radiogroup"]').findAll('[role="radio"]')
    await radios()[1]!.trigger('click')
    await radios()[1]!.trigger('keydown', { key: 'ArrowRight' })

    expect(radios()[2]!.attributes('aria-checked')).toBe('true')
    expect(radios().map((r) => r.attributes('tabindex'))).toEqual(['-1', '-1', '0'])
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    await radios()[2]!.trigger('keydown', { key: 'ArrowRight' })
    expect(radios()[0]!.attributes('aria-checked')).toBe('true')
  })
})
