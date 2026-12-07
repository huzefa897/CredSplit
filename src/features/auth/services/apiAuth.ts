import type { ApiAuth } from '@/shared/services/api'
import { authService } from '@/features/auth/services/auth.service'
import { AuthError } from '@/features/auth/services/authErrors'

// Lets the shared API client sign requests with the signed-in person's token without importing
// this feature: main.ts registers it with setApiAuth().
export const apiAuth: ApiAuth = {
  getAuthorization: () => authService.getAuthorization(),
  networkFailure: (error) =>
    error instanceof AuthError && error.code === 'network' ? error.message : null,
}
