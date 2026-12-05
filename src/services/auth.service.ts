import { authProvider, type SignInMethod } from '@/services/authProviders'
import {
  devLoginEmail,
  endDevSession,
  isDevUser,
  readDevSession,
  startDevSession,
  subscribeToDevSession,
} from '@/services/devLogin'
import type { AuthUser } from '@/types/auth'

// The app's single entry point for authentication. It knows nothing about any identity provider
// SDK: the provider (services/authProviders) does the signing in, and dev login sits on top of it
// in local development.

export const authService = {
  // The sign-in methods to offer on the login page.
  signInMethods: authProvider.signInMethods,

  // Called once with the restored session (or null), then on every sign-in/out.
  onAuthStateChanged(listener: (user: AuthUser | null) => void): () => void {
    if (!devLoginEmail()) {
      return authProvider.onAuthStateChanged(listener)
    }

    // Dev login (local development only). The provider is still followed, so a real sign-in after
    // a dev logout is tracked as usual, but it's optional (a machine with no provider config can
    // still reach the login page) and ignored while a dev session is active.
    const stopDev = subscribeToDevSession(listener)
    const session = readDevSession()
    if (session) listener(session)

    let stopProvider = () => {}
    try {
      stopProvider = authProvider.onAuthStateChanged((user) => {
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

  // The email dev login signs in as, or null when it's off (always in production builds).
  devLoginEmail,
  isDevUser,

  // Local development only: signs in as devLoginEmail() without the provider.
  signInAsDev(): AuthUser {
    return startDevSession()
  },

  // Call it straight from a click, or the browser may block the provider's popup. Whether this
  // account may use the app is the backend's call (/me).
  signIn(method: SignInMethod): Promise<AuthUser> {
    return authProvider.signIn(method)
  },

  // A current access token for the API, or null when signed out.
  getAccessToken(): Promise<string | null> {
    return authProvider.getAccessToken()
  },

  // The Authorization header for the API: a dev session's email, else the provider's token.
  async getAuthorization(): Promise<string | null> {
    const dev = readDevSession()
    if (dev) return `Dev ${dev.email}`
    const token = await this.getAccessToken()
    return token ? `Bearer ${token}` : null
  },

  async logout(): Promise<void> {
    if (readDevSession()) {
      endDevSession()
      // Also end any provider session, so a reload doesn't sign back in as it. Optional: dev
      // login works without provider config.
      try {
        await authProvider.signOut()
      } catch {
        // No provider config, or nothing to sign out of.
      }
      return
    }
    await authProvider.signOut()
  },
}
