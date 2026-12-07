import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { authService } from '@/features/auth/services/auth.service'
import { AuthError } from '@/features/auth/services/authErrors'
import { useAuthStore } from '@/features/auth/stores/auth'
import { resetAuthService } from '@/test/mocks/authService'
import LoginView from '@/features/auth/views/LoginView.vue'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/auth/services/me.service', () => import('@/test/mocks/meService'))

async function mountView() {
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push('/login')
  return mount(LoginView, { global: { plugins: [pinia, router] }, attachTo: document.body })
}

async function signIn(view: Awaited<ReturnType<typeof mountView>>) {
  await view.get('button').trigger('click')
  await flushPromises()
}

beforeEach(() => {
  resetAuthService()
})

describe('LoginView', () => {
  it('signs in with Google and goes home', async () => {
    const view = await mountView()

    await signIn(view)

    expect(authService.signIn).toHaveBeenCalledWith('google')
    expect(router.currentRoute.value.name).toBe('home')
    view.unmount()
  })

  it('stays on login without an error when the person closes Google', async () => {
    vi.mocked(authService.signIn).mockRejectedValue(new AuthError('cancelled'))
    const view = await mountView()

    await signIn(view)

    expect(router.currentRoute.value.name).toBe('login')
    expect(view.find('[role="alert"]').exists()).toBe(false)
    view.unmount()
  })

  it('stays on login and shows the error when sign-in fails', async () => {
    vi.mocked(authService.signIn).mockRejectedValue(new Error('down'))
    const view = await mountView()

    await signIn(view)

    expect(router.currentRoute.value.name).toBe('login')
    expect(view.get('[role="alert"]').text()).toBe('Unable to sign in. Please try again.')
    view.unmount()
  })

  it.each([
    ['too-many-requests', 'Too many attempts. Please wait a while and try again.'],
    ['popup-blocked', 'Your browser blocked the sign-in window. Allow pop-ups and try again.'],
    ['network', 'No connection. Check your internet and try again.'],
    ['not-configured', "Sign-in isn't available right now. Contact an administrator."],
  ] as const)('explains a %s failure', async (code, message) => {
    vi.mocked(authService.signIn).mockRejectedValue(new AuthError(code))
    const view = await mountView()

    await signIn(view)

    expect(view.get('[role="alert"]').text()).toBe(message)
    view.unmount()
  })

  it('clears a stale error from an earlier attempt on mount', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useAuthStore()
    vi.mocked(authService.signIn).mockRejectedValueOnce(new Error('down'))
    await store.signIn('google').catch(() => {})

    const view = mount(LoginView, { global: { plugins: [pinia, router] } })
    await flushPromises()

    expect(store.error).toBeNull()
    expect(view.find('[role="alert"]').exists()).toBe(false)
  })

  it('explains why the user was signed out', async () => {
    const view = await mountView()

    await useAuthStore().endSession(
      "This Google account isn't registered. Contact an administrator to be added.",
    )
    await flushPromises()

    expect(view.get('[role="alert"]').text()).toBe(
      "This Google account isn't registered. Contact an administrator to be added.",
    )
    view.unmount()
  })

  it('says when sign-in could not start', async () => {
    vi.mocked(authService.onAuthStateChanged).mockImplementation(() => {
      throw new AuthError('not-configured')
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const view = await mountView()
    // The first navigation runs it in the app; the shared test router may already be on /login.
    await useAuthStore().init()
    await flushPromises()

    expect(view.get('[role="alert"]').text()).toBe(
      "Sign-in isn't available right now. Contact an administrator.",
    )
    view.unmount()
  })

  it('offers no dev sign-in by default', async () => {
    const view = await mountView()

    expect(view.text()).not.toContain('Dev sign-in')
    view.unmount()
  })

  it('signs in as the dev email without Google when dev login is on', async () => {
    vi.mocked(authService.devLoginEmail).mockReturnValue('dev@example.test')
    const view = await mountView()
    // The shared test router's guards may use an earlier test's stores, so this checks the
    // navigation asked for rather than where the guards end up.
    const replace = vi.spyOn(router, 'replace').mockResolvedValue(undefined)
    await vi.waitFor(() => expect(view.text()).toContain('Dev sign-in')) // loaded on demand

    const button = view.findAll('button').find((b) => b.text().startsWith('Dev sign-in'))!
    expect(button.text()).toBe('Dev sign-in as dev@example.test')
    await button.trigger('click')
    await flushPromises()

    expect(authService.signInAsDev).toHaveBeenCalled()
    expect(authService.signIn).not.toHaveBeenCalled()
    expect(useAuthStore().user).not.toBeNull()
    expect(replace).toHaveBeenCalledWith({ name: 'home' })
    replace.mockRestore()
    view.unmount()
  })
})
