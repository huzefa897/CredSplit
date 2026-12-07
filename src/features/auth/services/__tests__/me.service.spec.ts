import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/shared/services/api'
import { ApiError } from '@/shared/services/apiError'
import { meService, parseMe } from '@/features/auth/services/me.service'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.unmock('@/features/auth/services/me.service')

const me = { id: 7, name: 'Test Person', email: 'person@example.com' }

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('parseMe', () => {
  it('reads a valid /me response', () => {
    expect(parseMe(me)).toEqual(me)
  })

  it('keeps only the known fields', () => {
    expect(parseMe({ ...me, isStaff: true })).toEqual(me)
  })

  it.each([
    ['not an object', null],
    ['a string id', { ...me, id: '7' }],
    ['a missing name', { id: 7, email: 'person@example.com' }],
    ['a missing email', { ...me, email: undefined }],
  ])('rejects %s', (_label, data) => {
    expect(() => parseMe(data)).toThrow(ApiError)
  })
})

describe('meService.getMe', () => {
  it('fetches /me/ and returns the parsed person', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: me })

    await expect(meService.getMe()).resolves.toEqual(me)
    expect(get).toHaveBeenCalledWith('/me/')
  })

  it('turns request failures into API errors', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new Error('boom'))

    await expect(meService.getMe()).rejects.toMatchObject({ kind: 'unknown' })
  })

  it('rejects a malformed response', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { id: 'x' } })

    await expect(meService.getMe()).rejects.toMatchObject({ kind: 'invalid-response' })
  })
})
