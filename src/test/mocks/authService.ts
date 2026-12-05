import { vi } from 'vitest'

import type { AuthUser } from '@/types/auth'

// A fake authService for view, store and router tests. Use it with
//   vi.mock('@/services/auth.service', () => import('@/test/mocks/authService'))
// and call resetAuthService() in beforeEach. Nothing here touches an auth provider.

export const testUser: AuthUser = { id: 'provider-uid-1', email: 'owner@example.com' }

let restoredUser: AuthUser | null = null

// The session the provider "restores" when the auth store initialises.
export function signInAs(user: AuthUser | null = testUser) {
  restoredUser = user
}

export const authService = {
  signInMethods: ['google'] as const,
  onAuthStateChanged: vi.fn(),
  signIn: vi.fn(),
  getAccessToken: vi.fn(),
  getAuthorization: vi.fn(),
  devLoginEmail: vi.fn(),
  isDevUser: vi.fn(),
  signInAsDev: vi.fn(),
  logout: vi.fn(),
}

export function resetAuthService() {
  restoredUser = null
  authService.onAuthStateChanged.mockReset().mockImplementation((listener) => {
    listener(restoredUser)
    return () => {}
  })
  authService.signIn.mockReset().mockResolvedValue(testUser)
  authService.getAccessToken.mockReset().mockResolvedValue('test-id-token')
  authService.getAuthorization.mockReset().mockResolvedValue('Bearer test-id-token')
  authService.devLoginEmail.mockReset().mockReturnValue(null)
  authService.isDevUser
    .mockReset()
    .mockImplementation((user: AuthUser | null) => user?.id.startsWith('dev:') ?? false)
  authService.signInAsDev.mockReset().mockReturnValue(testUser)
  authService.logout.mockReset().mockResolvedValue(undefined)
}

resetAuthService()
