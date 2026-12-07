import type { AuthUser } from '@/features/auth/types/auth'

// The ways a person can sign in. Add one here (e.g. 'microsoft', 'email-link') when a provider
// supports it, then give it a button on the login page.
export type SignInMethod = 'google'

// What the app needs from an identity provider (Firebase, Supabase, Auth0, Cognito, ...).
// Nothing outside services/authProviders/ imports a provider SDK: everything goes through this
// interface via services/auth.service.ts. To switch providers, write another implementation
// next to firebase/ and select it in services/authProviders/index.ts.
//
// Every method that can fail throws an AuthError (services/authErrors.ts): map the SDK's own
// error codes inside the provider, so the rest of the app never sees them.
export interface AuthProvider {
  // Shown in logs only.
  readonly name: string

  // The methods this provider is set up for; the login page offers only these.
  readonly signInMethods: readonly SignInMethod[]

  // Called once with the restored session (or null), then on every sign-in/out. Returns an
  // unsubscribe function. May throw AuthError('not-configured') when the provider has no config.
  onAuthStateChanged(listener: (user: AuthUser | null) => void): () => void

  // Signs in interactively. A redirect- or popup-based flow must be started straight from a click.
  // Throws AuthError('cancelled') when the person backs out.
  signIn(method: SignInMethod): Promise<AuthUser>

  // The Authorization header value for the API (e.g. `Bearer <token>`), or null when signed out.
  // The provider caches and refreshes any token; the app never stores it.
  getAuthorization(): Promise<string | null>

  signOut(): Promise<void>
}
