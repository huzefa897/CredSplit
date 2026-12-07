import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authService } from '@/features/auth/services/auth.service'
import { AuthError } from '@/features/auth/services/authErrors'
import { useAuthStore } from '@/features/auth/stores/auth'
import { resetAuthService, signInAs, testUser } from '@/test/mocks/authService'
import type { AuthUser } from '@/features/auth/types/auth'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))

beforeEach(() => {
  resetAuthService()
  setActivePinia(createPinia())
})

describe('auth store', () => {
  describe('init', () => {
    it('starts signed out and not ready', () => {
      const store = useAuthStore()

      expect(store.ready).toBe(false)
      expect(store.isAuthenticated).toBe(false)
    })

    it('becomes ready with the session the provider restored', async () => {
      signInAs()
      const store = useAuthStore()

      await store.init()

      expect(store.ready).toBe(true)
      expect(store.user).toEqual(testUser)
    })

    it('becomes ready signed out when there is no session', async () => {
      const store = useAuthStore()

      await store.init()

      expect(store.ready).toBe(true)
      expect(store.isAuthenticated).toBe(false)
    })

    it('subscribes once however often it is called', async () => {
      const store = useAuthStore()

      await Promise.all([store.init(), store.init()])
      await store.init()

      expect(authService.onAuthStateChanged).toHaveBeenCalledTimes(1)
    })

    it('follows later sign-ins and sign-outs', async () => {
      let notify: (user: AuthUser | null) => void = () => {}
      vi.mocked(authService.onAuthStateChanged).mockImplementation((listener) => {
        notify = listener
        listener(testUser)
        return () => {}
      })
      const store = useAuthStore()
      await store.init()

      notify(null)

      expect(store.isAuthenticated).toBe(false)
    })

    it('becomes ready signed out with a setup error when the auth provider cannot start', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(authService.onAuthStateChanged).mockImplementation(() => {
        throw new AuthError('not-configured')
      })
      const store = useAuthStore()

      await store.init()

      expect(store.ready).toBe(true)
      expect(store.isAuthenticated).toBe(false)
      expect(store.loginNotice).toBe("Sign-in isn't available right now. Contact an administrator.")
    })
  })

  describe('signInAsDev', () => {
    it('signs in through the auth service and clears old messages', () => {
      const store = useAuthStore()
      store.loginNotice = 'old notice'

      store.signInAsDev()

      expect(authService.signInAsDev).toHaveBeenCalled()
      expect(store.user).toEqual(testUser)
      expect(store.loginNotice).toBeNull()
    })
  })

  describe('signIn', () => {
    it('signs in with the Google account', async () => {
      const store = useAuthStore()

      await store.signIn('google')

      expect(authService.signIn).toHaveBeenCalledWith('google')
      expect(store.user).toEqual(testUser)
      expect(store.error).toBeNull()
    })

    it('sets loading while Google is open', async () => {
      const store = useAuthStore()

      const request = store.signIn('google')
      expect(store.loading).toBe(true)

      await request
      expect(store.loading).toBe(false)
    })

    it("closing Google's window is not an error", async () => {
      vi.mocked(authService.signIn).mockRejectedValue(new AuthError('cancelled'))
      const store = useAuthStore()

      await expect(store.signIn('google')).resolves.toBeUndefined()

      expect(store.isAuthenticated).toBe(false)
      expect(store.error).toBeNull()
      expect(store.loading).toBe(false)
    })

    it.each([
      ['popup-blocked', 'Your browser blocked the sign-in window. Allow pop-ups and try again.'],
      ['account-exists', 'This email is set up to sign in another way. Contact an administrator.'],
      ['user-disabled', 'This account has been disabled. Contact an administrator.'],
      ['network', 'No connection. Check your internet and try again.'],
    ] as const)('explains %s and rethrows', async (code, message) => {
      vi.mocked(authService.signIn).mockRejectedValue(new AuthError(code))
      const store = useAuthStore()

      await expect(store.signIn('google')).rejects.toThrow(AuthError)

      expect(store.error).toBe(message)
      expect(store.isAuthenticated).toBe(false)
      expect(store.loading).toBe(false)
    })

    it('falls back to a general message for unexpected failures', async () => {
      vi.mocked(authService.signIn).mockRejectedValue(new Error('boom'))
      const store = useAuthStore()

      await store.signIn('google').catch(() => {})

      expect(store.error).toBe('Unable to sign in. Please try again.')
    })
  })

  it('clearError clears the error', async () => {
    vi.mocked(authService.signIn).mockRejectedValueOnce(new Error('down'))
    const store = useAuthStore()
    await store.signIn('google').catch(() => {})

    store.clearError()

    expect(store.error).toBeNull()
  })

  describe('logout', () => {
    it('signs out and clears the user', async () => {
      signInAs()
      const store = useAuthStore()
      await store.init()

      await store.logout()

      expect(authService.logout).toHaveBeenCalled()
      expect(store.user).toBeNull()
    })

    it('endSession signs out and leaves a notice for the login page', async () => {
      signInAs()
      const store = useAuthStore()
      await store.init()

      await store.endSession('Not registered.')

      expect(authService.logout).toHaveBeenCalled()
      expect(store.isAuthenticated).toBe(false)
      expect(store.loginNotice).toBe('Not registered.')
    })

    it('signing in again clears the notice', async () => {
      const store = useAuthStore()
      await store.endSession('Not registered.')

      await store.signIn('google')

      expect(store.loginNotice).toBeNull()
    })
  })
})
