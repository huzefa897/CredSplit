import { authProvider, type SignInMethod } from '@/services/authProviders'
import type { AuthUser } from '@/features/auth/types/auth'

// The app's single entry point for authentication. It knows nothing about any identity provider
// SDK: the provider (services/authProviders) does the signing in, and dev login is an adapter
// layered on it in local development (authProviders/withDevLogin.ts).

export const authService = {
  // The sign-in methods to offer on the login page.
  signInMethods: authProvider.signInMethods,

  // Called once with the restored session (or null), then on every sign-in/out.
  onAuthStateChanged: (listener: (user: AuthUser | null) => void) =>
    authProvider.onAuthStateChanged(listener),

  // The email dev login signs in as, or null when it's off (always in production builds).
  devLoginEmail: () => authProvider.devLoginEmail(),
  isDevUser: (user: AuthUser | null) => authProvider.isDevUser(user),

  // Local development only: signs in as devLoginEmail() without the provider.
  signInAsDev: () => authProvider.signInAsDev(),

  // Call it straight from a click, or the browser may block the provider's popup. Whether this
  // account may use the app is the backend's call (/me).
  signIn: (method: SignInMethod) => authProvider.signIn(method),

  // The Authorization header for the API, or null when signed out.
  getAuthorization: () => authProvider.getAuthorization(),

  logout: () => authProvider.signOut(),
}
