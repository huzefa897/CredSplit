import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { authService } from '@/features/auth/services/auth.service'
import { meService } from '@/features/auth/services/me.service'
import { resetAuthService, signInAs, testUser } from '@/test/mocks/authService'
import { resetMeService } from '@/test/mocks/meService'
import type { AuthUser } from '@/features/auth/types/auth'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/auth/services/me.service', () => import('@/test/mocks/meService'))

// A fresh pinia per navigation: the auth store waits for the provider's restored session.
// force: the shared router may already be on this path from an earlier test.
async function navigate(path: string) {
  setActivePinia(createPinia())
  await router.push({ path, force: true })
  return router.currentRoute.value.name
}

beforeEach(() => {
  resetAuthService()
  resetMeService()
})

describe('route guards', () => {
  it('waits for the auth provider to restore the session before deciding', async () => {
    let restore: (user: AuthUser | null) => void = () => {}
    vi.mocked(authService.onAuthStateChanged).mockImplementation((listener) => {
      restore = listener
      return () => {}
    })
    setActivePinia(createPinia())

    let settled = false
    const navigation = router.push({ path: '/', force: true }).then(() => (settled = true))
    await flushPromises()
    expect(settled).toBe(false)

    restore(testUser)
    await navigation

    expect(router.currentRoute.value.name).toBe('home')
  })

  describe('signed out', () => {
    it('shows login', async () => {
      expect(await navigate('/login')).toBe('login')
    })

    it('sends home to login', async () => {
      expect(await navigate('/')).toBe('login')
    })

    it('sends unknown paths to login', async () => {
      expect(await navigate('/nope')).toBe('login')
    })

    it('never asks the backend who is signed in', async () => {
      await navigate('/')

      expect(meService.getMe).not.toHaveBeenCalled()
    })
  })

  describe('signed in', () => {
    beforeEach(() => signInAs())

    it('allows home', async () => {
      expect(await navigate('/')).toBe('home')
    })

    it('sends login to home', async () => {
      expect(await navigate('/login')).toBe('home')
    })

    it('sends unknown paths to home', async () => {
      expect(await navigate('/nope')).toBe('home')
    })
  })
})
