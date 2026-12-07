import { ref, watch } from 'vue'
import { defineStore } from 'pinia'

import { ApiError, apiErrorMessage, isRetryableError } from '@/shared/services/apiError'
import { meService } from '@/features/auth/services/me.service'
import { useAuthStore } from '@/features/auth/stores/auth'
import type { Me } from '@/features/auth/types/me'

export type MeStatus = 'idle' | 'loading' | 'ready' | 'error'

export const NOT_REGISTERED_MESSAGE =
  "This Google account isn't registered. Contact an administrator to be added."

export const DEV_LOGIN_REFUSED_MESSAGE =
  'The backend refused dev login. Run it with DJANGO_ENV=dev in backend/.env, from this machine.'

function messageFor(error: unknown): string {
  return apiErrorMessage(
    error,
    { unavailable: "Sign-in couldn't be checked right now. Please try again shortly." },
    'Unable to load your account. Please try again.',
  )
}

// Who the backend says the signed-in person is (GET /api/v1/me/). The auth provider proves the
// account; this is where the backend accepts (or refuses) it.
export const useMeStore = defineStore('me', () => {
  const authStore = useAuthStore()

  const me = ref<Me | null>(null)
  const status = ref<MeStatus>('idle')
  const error = ref<string | null>(null)
  const retryable = ref(true)
  // The auth user `me` belongs to, so another account never sees a stale answer.
  const loadedForUserId = ref<string | null>(null)

  // The pending /me request and the account it's for. Never shared across accounts: a
  // response for an account that has since signed out is discarded.
  let inFlight: { userId: string; promise: Promise<void> } | null = null

  // Idempotent for the same user; doubles as Retry after an error.
  function load(): Promise<void> {
    const userId = authStore.user?.id ?? null
    if (!userId) return Promise.resolve()
    if (status.value === 'ready' && loadedForUserId.value === userId) return Promise.resolve()
    if (inFlight?.userId === userId) return inFlight.promise

    const request: { userId: string; promise: Promise<void> } = {
      userId,
      promise: Promise.resolve(),
    }
    // Registered before the request starts, so isCurrent() holds from the first line.
    inFlight = request
    const isCurrent = () => inFlight === request && authStore.user?.id === userId

    request.promise = (async () => {
      status.value = 'loading'
      error.value = null

      try {
        const result = await meService.getMe()
        if (!isCurrent()) return

        me.value = result
        loadedForUserId.value = userId
        status.value = 'ready'
      } catch (err) {
        if (!isCurrent()) return

        // The provider verified the account, but nobody added it: sign out and say why.
        if (err instanceof ApiError && err.code === 'not_registered') {
          clear()
          await authStore.endSession(NOT_REGISTERED_MESSAGE)
          return
        }

        // Dev login (local development only) refused: retrying won't help, so say what to fix.
        if (err instanceof ApiError && err.kind === 'unauthorized' && authStore.isDevSession) {
          clear()
          await authStore.endSession(DEV_LOGIN_REFUSED_MESSAGE)
          return
        }

        me.value = null
        loadedForUserId.value = null
        error.value = messageFor(err)
        retryable.value = isRetryableError(err)
        status.value = 'error'
      } finally {
        if (inFlight === request) inFlight = null
      }
    })()

    return request.promise
  }

  function clear() {
    // Any pending response is now for a previous session.
    inFlight = null
    me.value = null
    status.value = 'idle'
    error.value = null
    retryable.value = true
    loadedForUserId.value = null
  }

  // Whoever the provider says is signed in, this store follows: when the account signs out or
  // changes (a logout, another tab, a revoked session), the previous person's answer goes with it,
  // so no caller has to remember to clear it. Sync, so it's gone before anything reacts to the
  // new user. Per-user stores that come later should follow the same way.
  watch(
    () => authStore.user?.id ?? null,
    (userId, previousUserId) => {
      if (userId !== previousUserId) clear()
    },
    { flush: 'sync' },
  )

  return { me, status, error, retryable, load, clear }
})
