import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/services/apiError'
import { authService } from '@/services/auth.service'
import { meService } from '@/services/me.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetMeService, testMe } from '@/test/mocks/meService'
import HomeView from '@/views/HomeView.vue'

vi.mock('@/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/services/me.service', () => import('@/test/mocks/meService'))

async function mountHome() {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'home', force: true })
  const view = mount(HomeView, { global: { plugins: [pinia, router] } })
  mounted.push(view)
  return view
}

const mounted: { unmount(): void }[] = []

afterEach(() => {
  mounted.splice(0).forEach((view) => view.unmount())
})

beforeEach(() => {
  resetAuthService()
  resetMeService()
})

describe('HomeView', () => {
  it('shows a skeleton while the account loads', async () => {
    vi.mocked(meService.getMe).mockReturnValue(new Promise(() => {}))
    const view = await mountHome()
    await flushPromises()

    expect(view.get('[role="status"]').text()).toBe('Loading your account…')
  })

  it('shows who the backend says is signed in', async () => {
    const view = await mountHome()
    await flushPromises()

    expect(view.text()).toContain("You're signed in")
    expect(view.text()).toContain(testMe.email)
    expect(view.get('header').text()).toContain(testMe.name)
  })

  it('shows a failure as an error with a retry, never as an empty account', async () => {
    vi.mocked(meService.getMe).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountHome()
    await flushPromises()

    expect(view.get('[role="alert"]').text()).toContain("Couldn't reach the server")

    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()

    expect(view.find('[role="alert"]').exists()).toBe(false)
    expect(view.text()).toContain(testMe.email)
  })

  it('logs out and returns to login', async () => {
    const view = await mountHome()
    await flushPromises()

    await view.get('header button').trigger('click')
    await flushPromises()

    expect(authService.logout).toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('login')
  })
})
