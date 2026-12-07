import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authService } from '@/features/auth/services/auth.service'
import { AuthError } from '@/features/auth/services/authErrors'
import type { AuthUser } from '@/features/auth/types/auth'

// authService only talks to the AuthProvider interface, so a fake provider stands in for
// whichever real one (Firebase, ...) the app uses. Each provider has its own tests.
const fakeProvider = vi.hoisted(() => ({
  name: 'fake',
  signInMethods: ['google'] as const,
  onAuthStateChanged: vi.fn(),
  signIn: vi.fn(),
  getAuthorization: vi.fn(),
  devLoginEmail: vi.fn(),
  isDevUser: vi.fn(),
  signInAsDev: vi.fn(),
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
  fakeProvider.getAuthorization.mockResolvedValue(null)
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
  it("is the provider's Authorization header, or null when signed out", async () => {
    fakeProvider.getAuthorization.mockResolvedValue('Bearer abc')
    await expect(authService.getAuthorization()).resolves.toBe('Bearer abc')

    fakeProvider.getAuthorization.mockResolvedValue(null)
    await expect(authService.getAuthorization()).resolves.toBeNull()
  })
})

describe('dev login', () => {
  it("is the provider's", () => {
    fakeProvider.devLoginEmail.mockReturnValue('dev@example.test')
    fakeProvider.isDevUser.mockReturnValue(true)
    fakeProvider.signInAsDev.mockReturnValue(providerUser)

    expect(authService.devLoginEmail()).toBe('dev@example.test')
    expect(authService.isDevUser(providerUser)).toBe(true)
    expect(authService.signInAsDev()).toEqual(providerUser)
  })
})
