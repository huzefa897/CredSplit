import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthError } from '@/features/auth/services/authErrors'
import type { AuthProvider } from '@/services/authProviders/types'
import { withDevLogin, type DevLoginProvider } from '@/services/authProviders/withDevLogin'
import type { AuthUser } from '@/features/auth/types/auth'

// The dev adapter wraps whichever real provider the app uses, so a fake one stands in.
const base = {
  name: 'fake',
  signInMethods: ['google'] as const,
  onAuthStateChanged: vi.fn(),
  signIn: vi.fn(),
  getAuthorization: vi.fn(),
  signOut: vi.fn(),
} satisfies AuthProvider

const providerUser: AuthUser = { id: 'provider-uid-1', email: 'owner@example.com' }
const devUser: AuthUser = { id: 'dev:dev@example.test', email: 'dev@example.test' }

function baseListener() {
  return base.onAuthStateChanged.mock.calls[0]![0] as (user: AuthUser | null) => void
}

let provider: DevLoginProvider

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  base.onAuthStateChanged.mockReturnValue(() => {})
  base.getAuthorization.mockResolvedValue(null)
  base.signOut.mockResolvedValue(undefined)
  provider = withDevLogin(base)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('with dev login off', () => {
  it('is the wrapped provider, untouched', async () => {
    const listener = vi.fn()
    provider.onAuthStateChanged(listener)
    baseListener()(providerUser)
    base.getAuthorization.mockResolvedValue('Bearer abc')

    expect(listener).toHaveBeenCalledWith(providerUser)
    expect(provider.signInMethods).toEqual(['google'])
    await expect(provider.getAuthorization()).resolves.toBe('Bearer abc')
    await provider.signOut()
    expect(base.signOut).toHaveBeenCalled()
  })

  it('has no dev session to start', () => {
    expect(provider.devLoginEmail()).toBeNull()
    expect(() => provider.signInAsDev()).toThrow(AuthError)
  })
})

describe('with dev login on', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_DEV_LOGIN_EMAIL', 'dev@example.test')
    provider = withDevLogin(base)
  })

  it('knows which users are dev users', () => {
    expect(provider.devLoginEmail()).toBe('dev@example.test')
    expect(provider.isDevUser(devUser)).toBe(true)
    expect(provider.isDevUser(providerUser)).toBe(false)
    expect(provider.isDevUser(null)).toBe(false)
  })

  it('signs in without the base provider, sends a Dev authorization and signs out', async () => {
    const listener = vi.fn()
    provider.onAuthStateChanged(listener)

    const user = provider.signInAsDev()

    expect(user).toEqual(devUser)
    expect(listener).toHaveBeenLastCalledWith(user)
    await expect(provider.getAuthorization()).resolves.toBe('Dev dev@example.test')

    await provider.signOut()

    expect(listener).toHaveBeenLastCalledWith(null)
    // Any provider session ends too, so a reload doesn't sign back in as it.
    expect(base.signOut).toHaveBeenCalled()
    await expect(provider.getAuthorization()).resolves.toBeNull()
  })

  it('a dev logout still works when the provider has no config', async () => {
    base.signOut.mockRejectedValue(new Error('no config'))
    provider.signInAsDev()

    await expect(provider.signOut()).resolves.toBeUndefined()
  })

  it('restores a saved dev session, ignoring the provider while it lasts', () => {
    provider.signInAsDev()
    const listener = vi.fn()

    provider.onAuthStateChanged(listener)
    baseListener()(null)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith(devUser)
  })

  it('follows the provider again after a dev logout, so a later real session is tracked', async () => {
    provider.signInAsDev()
    const listener = vi.fn()
    provider.onAuthStateChanged(listener)

    await provider.signOut()
    baseListener()(providerUser)
    baseListener()(null)

    expect(listener).toHaveBeenNthCalledWith(3, providerUser)
    expect(listener).toHaveBeenLastCalledWith(null)
  })

  it('reaches the login page with no provider config', () => {
    base.onAuthStateChanged.mockImplementation(() => {
      throw new AuthError('not-configured')
    })
    const listener = vi.fn()

    provider.onAuthStateChanged(listener)

    expect(listener).toHaveBeenCalledWith(null)
  })

  it('is off in a production build', () => {
    vi.stubEnv('DEV', false)

    expect(provider.devLoginEmail()).toBeNull()
    expect(() => provider.signInAsDev()).toThrow(AuthError)
  })
})
