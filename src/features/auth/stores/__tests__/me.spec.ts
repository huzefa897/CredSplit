import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, type ApiErrorKind } from '@/shared/services/apiError'
import { authService } from '@/features/auth/services/auth.service'
import { meService } from '@/features/auth/services/me.service'
import { useAuthStore } from '@/features/auth/stores/auth'
import {
  DEV_LOGIN_REFUSED_MESSAGE,
  NOT_REGISTERED_MESSAGE,
  useMeStore,
} from '@/features/auth/stores/me'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetMeService, testMe } from '@/test/mocks/meService'
import type { AuthUser } from '@/features/auth/types/auth'
import type { Me } from '@/features/auth/types/me'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock('@/features/auth/services/me.service', () => import('@/test/mocks/meService'))

async function signedInStore() {
  signInAs()
  await useAuthStore().init()
  return useMeStore()
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  resetAuthService()
  resetMeService()
  setActivePinia(createPinia())
})

describe('me store', () => {
  it('does nothing while signed out', async () => {
    await useAuthStore().init()
    const store = useMeStore()

    await store.load()

    expect(meService.getMe).not.toHaveBeenCalled()
    expect(store.status).toBe('idle')
  })

  it('loads the signed-in person', async () => {
    const store = await signedInStore()

    await store.load()

    expect(store.status).toBe('ready')
    expect(store.me).toEqual(testMe)
  })

  it('loads once for the same user, sharing an in-flight request', async () => {
    const store = await signedInStore()

    await Promise.all([store.load(), store.load()])
    await store.load()

    expect(meService.getMe).toHaveBeenCalledTimes(1)
  })

  it('reloads for a different user', async () => {
    let notify: (user: AuthUser | null) => void = () => {}
    vi.mocked(authService.onAuthStateChanged).mockImplementation((listener) => {
      notify = listener
      listener({ id: 'first', email: 'first@example.com' })
      return () => {}
    })
    await useAuthStore().init()
    const store = useMeStore()
    await store.load()

    notify({ id: 'second', email: 'second@example.com' })
    await store.load()

    expect(meService.getMe).toHaveBeenCalledTimes(2)
  })

  describe('when the account changes while /me is pending', () => {
    let notify: (user: AuthUser | null) => void = () => {}
    const first = { id: 'first', email: 'first@example.com' }
    const second = { id: 'second', email: 'second@example.com' }
    const firstMe: Me = { id: 1, name: 'First', email: first.email }
    const secondMe: Me = { id: 2, name: 'Second', email: second.email }

    beforeEach(async () => {
      vi.mocked(authService.onAuthStateChanged).mockImplementation((listener) => {
        notify = listener
        listener(first)
        return () => {}
      })
      await useAuthStore().init()
    })

    it('never gives the new account the previous account’s pending request', async () => {
      const firstResponse = deferred<Me>()
      const secondResponse = deferred<Me>()
      vi.mocked(meService.getMe)
        .mockReturnValueOnce(firstResponse.promise)
        .mockReturnValueOnce(secondResponse.promise)
      const store = useMeStore()

      const firstLoad = store.load()
      notify(second)
      store.clear()
      const secondLoad = store.load()

      expect(secondLoad).not.toBe(firstLoad)
      expect(meService.getMe).toHaveBeenCalledTimes(2)

      // The first account's answer arrives late and is discarded.
      firstResponse.resolve(firstMe)
      await firstLoad
      expect(store.me).toBeNull()

      secondResponse.resolve(secondMe)
      await secondLoad
      expect(store.me).toEqual(secondMe)
    })

    it('discards a late answer after sign-out, even without clear()', async () => {
      const firstResponse = deferred<Me>()
      vi.mocked(meService.getMe).mockReturnValueOnce(firstResponse.promise)
      const store = useMeStore()

      const firstLoad = store.load()
      notify(null)
      firstResponse.resolve(firstMe)
      await firstLoad

      expect(store.me).toBeNull()
    })

    it('discards a late failure for the previous account', async () => {
      const firstResponse = deferred<Me>()
      vi.mocked(meService.getMe).mockReturnValueOnce(firstResponse.promise)
      const store = useMeStore()

      const firstLoad = store.load()
      notify(second)
      firstResponse.reject(new ApiError('forbidden', 'forbidden', 'not_registered'))
      await firstLoad

      expect(authService.logout).not.toHaveBeenCalled()
      expect(store.status).not.toBe('error')
    })
  })

  it.each<[ApiErrorKind, string]>([
    ['unauthorized', "Your sign-in couldn't be verified. Log out and sign in again."],
    ['unavailable', "Sign-in couldn't be checked right now. Please try again shortly."],
    ['network', "Couldn't reach the server. Check your connection and try again."],
    ['rate-limited', 'Too many requests. Wait a minute and try again.'],
    ['invalid-response', 'Unable to load your account. Please try again.'],
  ])('reports a %s failure as an error', async (kind, message) => {
    vi.mocked(meService.getMe).mockRejectedValue(new ApiError(kind))
    const store = await signedInStore()

    await store.load()

    expect(store.status).toBe('error')
    expect(store.error).toBe(message)
    expect(store.me).toBeNull()
  })

  it('ends the session when the backend says the account is not registered', async () => {
    vi.mocked(meService.getMe).mockRejectedValue(
      new ApiError('forbidden', 'forbidden', 'not_registered'),
    )
    const store = await signedInStore()

    await store.load()

    expect(authService.logout).toHaveBeenCalled()
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(useAuthStore().loginNotice).toBe(NOT_REGISTERED_MESSAGE)
    expect(store.status).toBe('idle')
    expect(store.me).toBeNull()
  })

  it('ends a dev session the backend refuses, saying how to turn dev login on', async () => {
    vi.mocked(meService.getMe).mockRejectedValue(new ApiError('unauthorized'))
    signInAs({ id: 'dev:dev@example.test', email: 'dev@example.test' })
    await useAuthStore().init()
    const store = useMeStore()

    await store.load()

    expect(authService.logout).toHaveBeenCalled()
    expect(useAuthStore().loginNotice).toBe(DEV_LOGIN_REFUSED_MESSAGE)
    expect(store.status).toBe('idle')
  })

  it('treats other refusals as errors without signing out', async () => {
    vi.mocked(meService.getMe).mockRejectedValue(new ApiError('forbidden'))
    const store = await signedInStore()

    await store.load()

    expect(authService.logout).not.toHaveBeenCalled()
    expect(store.status).toBe('error')
    expect(store.retryable).toBe(false)
  })

  it('retries after an error', async () => {
    vi.mocked(meService.getMe).mockRejectedValueOnce(new ApiError('network'))
    const store = await signedInStore()
    await store.load()

    await store.load()

    expect(store.status).toBe('ready')
    expect(store.error).toBeNull()
    expect(store.me).toEqual(testMe)
  })

  describe('follows the signed-in account by itself', () => {
    function providerListener() {
      return vi.mocked(authService.onAuthStateChanged).mock.calls[0]![0] as (
        user: AuthUser | null,
      ) => void
    }

    it('forgets the person when they sign out, with no clear() call', async () => {
      const store = await signedInStore()
      await store.load()

      await useAuthStore().logout()

      expect(store.status).toBe('idle')
      expect(store.me).toBeNull()
    })

    it('forgets the person when the provider moves to another account', async () => {
      const store = await signedInStore()
      await store.load()

      providerListener()({ id: 'provider-uid-2', email: 'other@example.com' })

      expect(store.status).toBe('idle')
      expect(store.me).toBeNull()
    })

    it('keeps the person when the same account is reported again', async () => {
      const store = await signedInStore()
      await store.load()

      providerListener()({ id: 'provider-uid-1', email: 'owner@example.com' })

      expect(store.status).toBe('ready')
      expect(store.me).toEqual(testMe)
    })
  })

  it('clear forgets the person', async () => {
    const store = await signedInStore()
    await store.load()

    store.clear()

    expect(store.status).toBe('idle')
    expect(store.me).toBeNull()
  })
})
