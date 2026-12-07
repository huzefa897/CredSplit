import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import App from '@/App.vue'
import router from '@/router'
import { authService } from '@/features/auth/services/auth.service'
import { useMeStore } from '@/features/auth/stores/me'
import { resetAuthService, testUser } from '@/test/mocks/authService'
import { meService, resetMeService } from '@/test/mocks/meService'
import type { AuthUser } from '@/features/auth/types/auth'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/auth/services/me.service', () => import('@/test/mocks/meService'))
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))
vi.mock(
  '@/features/statements/services/statement.service',
  () => import('@/test/mocks/statementService'),
)

let notify: (user: AuthUser | null) => void = () => {}

async function openHome() {
  vi.mocked(authService.onAuthStateChanged).mockImplementation((listener) => {
    notify = listener
    listener(testUser)
    return () => {}
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ path: '/', force: true })
  const app = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return app
}

beforeEach(() => {
  resetAuthService()
  resetMeService()
})

describe('App', () => {
  it('leaves protected pages and clears per-user state when the auth provider ends the session', async () => {
    const app = await openHome()
    expect(useMeStore().me).not.toBeNull()

    notify(null)
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('login')
    expect(useMeStore().me).toBeNull()
    app.unmount()
  })

  it('loads the new account’s profile when another account replaces the session', async () => {
    const app = await openHome()
    const other = { id: 2, name: 'Someone Else', email: 'someone@example.com' }
    vi.mocked(meService.getMe).mockResolvedValueOnce(other)

    // Straight from one account to another, with no signed-out state in between.
    notify({ id: 'someone-else', email: 'someone@example.com' })
    await flushPromises()

    expect(meService.getMe).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.name).toBe('home')
    expect(useMeStore().me).toEqual(other)
    app.unmount()
  })

  it('never shows the previous account’s late /me response after a switch', async () => {
    const app = await openHome()
    const store = useMeStore()
    store.clear()

    let finishOld: (me: unknown) => void = () => {}
    vi.mocked(meService.getMe)
      .mockImplementationOnce(() => new Promise((resolve) => (finishOld = resolve)))
      .mockResolvedValueOnce({ id: 2, name: 'Someone Else', email: 'someone@example.com' })
    void store.load()

    notify({ id: 'someone-else', email: 'someone@example.com' })
    await flushPromises()
    finishOld({ id: 1, name: 'Stale Person', email: 'stale@example.com' })
    await flushPromises()

    expect(store.me?.name).toBe('Someone Else')
    app.unmount()
  })
})
