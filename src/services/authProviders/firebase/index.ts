import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth'

import { AuthError, type AuthErrorCode } from '@/features/auth/services/authErrors'
import { getFirebaseAuth } from '@/services/authProviders/firebase/config'
import type { AuthProvider, SignInMethod } from '@/services/authProviders/types'
import type { AuthUser } from '@/features/auth/types/auth'

// Firebase Auth. Firebase keeps the session itself (IndexedDB) and restores it asynchronously on
// load; listen with onAuthStateChanged rather than reading it synchronously.

const FIREBASE_ERROR_CODES: Record<string, AuthErrorCode> = {
  'auth/popup-closed-by-user': 'cancelled',
  'auth/cancelled-popup-request': 'cancelled',
  'auth/user-cancelled': 'cancelled',
  'auth/popup-blocked': 'popup-blocked',
  'auth/account-exists-with-different-credential': 'account-exists',
  'auth/too-many-requests': 'too-many-requests',
  'auth/network-request-failed': 'network',
  'auth/user-disabled': 'user-disabled',
  // Google sign-in disabled, bad API key, unlisted domain or a browser that can't do popups.
  'auth/operation-not-allowed': 'not-configured',
  'auth/operation-not-supported-in-this-environment': 'not-configured',
  'auth/invalid-api-key': 'not-configured',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'not-configured',
  'auth/configuration-not-found': 'not-configured',
  'auth/unauthorized-domain': 'not-configured',
  'auth/app-not-authorized': 'not-configured',
}

export function toAuthError(error: unknown): AuthError {
  if (error instanceof AuthError) return error

  const code =
    typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
  const message = error instanceof Error ? error.message : String(error)

  const authError = new AuthError(FIREBASE_ERROR_CODES[code] ?? 'unknown', message)

  // Users see a general message for these; the Firebase code says what to fix.
  if (authError.code === 'not-configured' || authError.code === 'unknown') {
    console.error(`Firebase sign-in failed (${code || 'no code'}): ${message}`)
  }

  return authError
}

function toAuthUser(user: User): AuthUser {
  return { id: user.uid, email: user.email ?? '' }
}

function providerFor(method: SignInMethod) {
  switch (method) {
    case 'google': {
      const provider = new GoogleAuthProvider()
      // Always asks which account, so a shared device doesn't sign in the wrong person.
      provider.setCustomParameters({ prompt: 'select_account' })
      return provider
    }
  }
}

export const firebaseAuthProvider: AuthProvider = {
  name: 'firebase',
  signInMethods: ['google'],

  onAuthStateChanged(listener) {
    return onAuthStateChanged(getFirebaseAuth(), (user) => listener(user ? toAuthUser(user) : null))
  },

  async signIn(method) {
    try {
      const credential = await signInWithPopup(getFirebaseAuth(), providerFor(method))
      return toAuthUser(credential.user)
    } catch (error) {
      throw toAuthError(error)
    }
  },

  // Firebase caches the ID token and refreshes it shortly before it expires; never force a
  // refresh per request.
  async getAuthorization() {
    const auth = getFirebaseAuth()
    await auth.authStateReady()
    return auth.currentUser ? `Bearer ${await auth.currentUser.getIdToken()}` : null
  },

  async signOut() {
    await signOut(getFirebaseAuth())
  },
}
