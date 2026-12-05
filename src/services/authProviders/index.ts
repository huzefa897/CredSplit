import { firebaseAuthProvider } from '@/services/authProviders/firebase'
import type { AuthProvider } from '@/services/authProviders/types'

export type { AuthProvider, SignInMethod } from '@/services/authProviders/types'

// The identity provider the app uses. This is the only line to change when switching providers:
// implement AuthProvider (types.ts) in a folder beside firebase/, import it here, and point the
// backend's token verification at the same provider.
export const authProvider: AuthProvider = firebaseAuthProvider
