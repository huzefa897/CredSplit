import { vi } from 'vitest'

import type { Me } from '@/features/auth/types/me'

// A fake meService. Use it with
//   vi.mock('@/features/auth/services/me.service', () => import('@/test/mocks/meService'))
// and call resetMeService() in beforeEach. By default the backend knows the signed-in person.

export const testMe: Me = { id: 1, name: 'Test Person', email: 'person@example.com' }

export const meService = {
  getMe: vi.fn(),
}

export function resetMeService() {
  meService.getMe.mockReset().mockResolvedValue(testMe)
}

resetMeService()
