import { api, toApiError } from '@/services/api'
import { ApiError } from '@/services/apiError'
import type { Me } from '@/types/me'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

// Validates the response rather than trusting its shape: a malformed answer is an error, never
// a half-filled person.
export function parseMe(data: unknown): Me {
  if (
    !isRecord(data) ||
    typeof data.id !== 'number' ||
    typeof data.name !== 'string' ||
    typeof data.email !== 'string'
  ) {
    throw new ApiError('invalid-response', 'Unexpected /me response')
  }

  return { id: data.id, name: data.name, email: data.email }
}

export const meService = {
  async getMe(): Promise<Me> {
    let data: unknown

    try {
      data = (await api.get('/me/')).data
    } catch (error) {
      throw toApiError(error)
    }

    return parseMe(data)
  },
}
