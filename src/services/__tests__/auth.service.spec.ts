import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { authService } from '@/services/auth.service'
import { AuthError } from '@/services/authErrors'
import type { AuthUser } from '@/types/auth'

// authService only talks to the AuthProvider interface, so a fake provider stands in for
// whichever real one (Firebase, ...) the app uses. Each provider has its own tests.
const fakeProvider = vi.hoisted(() => ({
  name: 'fake',
  signInMethods: ['google'] as const,
  onAuthStateChanged: vi.fn(),
  signIn: vi.fn(),
  getAccessToken: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock('@/services/authProviders', () => ({ authProvider: fakeProvider }))

const email = 'owner@example.com'
const providerUser: AuthUser = { id: 'provider-uid-1', email }

function providerListener() {
  return fakeProvider.onAuthStateChanged.mock.calls[0]![0] as (user: AuthUser | null) => void
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  fakeProvider.onAuthStateChanged.mockReturnValue(() => {})
  fakeProvider.getAccessToken.mockResolvedValue(null)
  fakeProvider.signOut.mockResolvedValue(undefined)
})

describe('authService', () => {
  it("offers the provider's sign-in methods", () => {
    expect(authService.signInMethods).toEqual(['google'])
  })

  it("follows the provider's auth state", () => {
    const listener = vi.fn()
    authService.onAuthStateChanged(listener)

    providerListener()(providerUser)
    providerListener()(null)

    expect(listener).toHaveBeenNthCalledWith(1, providerUser)
    expect(listener).toHaveBeenNthCalledWith(2, null)
  })

  it('signs in through the provider', async () => {
    fakeProvider.signIn.mockResolvedValue(providerUser)

    await expect(authService.signIn('google')).resolves.toEqual(providerUser)
    expect(fakeProvider.signIn).toHaveBeenCalledWith('google')
  })

  it("passes on the provider's AuthError", async () => {
    fakeProvider.signIn.mockRejectedValue(new AuthError('popup-blocked'))

    await expect(authService.signIn('google')).rejects.toMatchObject({ code: 'popup-blocked' })
  })

  it('logout signs out of the provider', async () => {
    await authService.logout()

    expect(fakeProvider.signOut).toHaveBeenCalled()
  })
})

describe('getAuthorization', () => {
  it("is a Bearer with the provider's token, or null when signed out", async () => {
    fakeProvider.getAccessToken.mockResolvedValue('abc')
    await expect(authService.getAuthorization()).resolves.toBe('Bearer abc')

    fakeProvider.getAccessToken.mockResolvedValue(null)
    await expect(authService.getAuthorization()).resolves.toBeNull()
  })
})

describe('dev login', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.stubEnv('VITE_DEV_LOGIN_EMAIL', 'dev@example.test')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('signs in without the provider, sends a Dev authorization and signs out', async () => {
    const listener = vi.fn()
    authService.onAuthStateChanged(listener)

    const user = authService.signInAsDev()

    expect(user.email).toBe('dev@example.test')
    expect(authService.isDevUser(user)).toBe(true)
    expect(listener).toHaveBeenLastCalledWith(user)
    await expect(authService.getAuthorization()).resolves.toBe('Dev dev@example.test')

    await authService.logout()

    expect(listener).toHaveBeenLastCalledWith(null)
    // Any provider session ends too, so a reload doesn't sign back in as it.
    expect(fakeProvider.signOut).toHaveBeenCalled()
    await expect(authService.getAuthorization()).resolves.toBeNull()
  })

  it('a dev logout still works when the provider has no config', async () => {
    fakeProvider.signOut.mockRejectedValue(new Error('no config'))
    authService.signInAsDev()

    await expect(authService.logout()).resolves.toBeUndefined()
    expect(authService.isDevUser(providerUser)).toBe(false)
  })

  it('restores a saved dev session, ignoring the provider while it lasts', () => {
    authService.signInAsDev()
    const listener = vi.fn()

    authService.onAuthStateChanged(listener)
    providerListener()(null)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith({ id: 'dev:dev@example.test', email: 'dev@example.test' })
  })

  it('follows the provider again after a dev logout, so a later real session is tracked', async () => {
    authService.signInAsDev()
    const listener = vi.fn()
    authService.onAuthStateChanged(listener)

    await authService.logout()
    providerListener()(providerUser)
    providerListener()(null)

    expect(listener).toHaveBeenNthCalledWith(3, providerUser)
    expect(listener).toHaveBeenLastCalledWith(null)
  })

  it('reaches the login page with no provider config', () => {
    fakeProvider.onAuthStateChanged.mockImplementation(() => {
      throw new AuthError('not-configured')
    })
    const listener = vi.fn()

    authService.onAuthStateChanged(listener)

    expect(listener).toHaveBeenCalledWith(null)
  })

  it('is off in a production build', () => {
    vi.stubEnv('DEV', false)

    expect(authService.devLoginEmail()).toBeNull()
    expect(() => authService.signInAsDev()).toThrow()
  })
})
