import { describe, expect, it } from 'vitest'

import { ApiError, RATE_LIMITED_MESSAGE, apiErrorMessage } from '@/shared/services/apiError'

describe('apiErrorMessage', () => {
  it('says the same words for every request that fails the same way', () => {
    expect(apiErrorMessage(new ApiError('network'))).toMatch(/reach the server/)
    expect(apiErrorMessage(new ApiError('rate-limited'))).toBe(RATE_LIMITED_MESSAGE)
    expect(apiErrorMessage(new ApiError('unavailable'))).toMatch(/try again shortly/i)
    expect(apiErrorMessage(new ApiError('unauthorized'))).toMatch(/sign in again/i)
  })

  it('falls back for anything else, including errors that are not ApiErrors', () => {
    expect(apiErrorMessage(new ApiError('conflict'), {}, 'Nope.')).toBe('Nope.')
    expect(apiErrorMessage(new Error('boom'), {}, 'Nope.')).toBe('Nope.')
  })

  it('lets a request word a kind in its own terms', () => {
    const overrides = { unavailable: 'Sign-in could not be checked.' }

    expect(apiErrorMessage(new ApiError('unavailable'), overrides)).toBe(
      'Sign-in could not be checked.',
    )
    expect(apiErrorMessage(new ApiError('network'), overrides)).toMatch(/reach the server/)
  })
})
