import { apiGet } from '@/shared/services/api'
import { ApiError } from '@/shared/services/apiError'
import type { Me } from '@/features/auth/types/me'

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
  getMe: (): Promise<Me> => apiGet('/me/', parseMe),
}
