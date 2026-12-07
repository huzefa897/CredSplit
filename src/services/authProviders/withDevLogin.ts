import {
  devLoginEmail,
  endDevSession,
  isDevUser,
  readDevSession,
  startDevSession,
  subscribeToDevSession,
} from '@/features/auth/services/devLogin'
import type { AuthProvider } from '@/services/authProviders/types'
import type { AuthUser } from '@/features/auth/types/auth'

// Dev login (local development only) as an adapter of its own: it wraps the real provider, and
// while a dev session is active it answers instead of it. Everything dev-specific lives here, so
// nothing above the AuthProvider interface branches on it. See docs/auth-and-access.md.
export interface DevLoginProvider extends AuthProvider {
  // The email dev login signs in as, or null when it's off (always in production builds).
  devLoginEmail(): string | null
  // Whether this user signed in through dev login rather than the wrapped provider.
  isDevUser(user: AuthUser | null): boolean
  // Signs in as devLoginEmail() without the wrapped provider. Throws AuthError('not-configured')
  // when dev login is off.
  signInAsDev(): AuthUser
}

export function withDevLogin(base: AuthProvider): DevLoginProvider {
  return {
    ...base,
    devLoginEmail,
    isDevUser,
    signInAsDev: startDevSession,

    onAuthStateChanged(listener) {
      if (!devLoginEmail()) return base.onAuthStateChanged(listener)

      // The wrapped provider is still followed, so a real sign-in after a dev logout is tracked as
      // usual, but it's optional (a machine with no provider config can still reach the login
      // page) and ignored while a dev session is active.
      const stopDev = subscribeToDevSession(listener)
      const session = readDevSession()
      if (session) listener(session)

      let stopProvider = () => {}
      try {
        stopProvider = base.onAuthStateChanged((user) => {
          if (!readDevSession()) listener(user)
        })
      } catch {
        // No provider config: only dev login can sign in.
        if (!session) listener(null)
      }
      return () => {
        stopDev()
        stopProvider()
      }
    },

    async getAuthorization() {
      const dev = readDevSession()
      return dev ? `Dev ${dev.email}` : base.getAuthorization()
    },

    async signOut() {
      if (!readDevSession()) return base.signOut()

      endDevSession()
      // Also end any provider session, so a reload doesn't sign back in as it. Optional: dev
      // login works without provider config.
      try {
        await base.signOut()
      } catch {
        // No provider config, or nothing to sign out of.
      }
    },
  }
}
