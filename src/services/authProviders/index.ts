import { firebaseAuthProvider } from '@/services/authProviders/firebase'
import { withDevLogin } from '@/services/authProviders/withDevLogin'

export type { AuthProvider, SignInMethod } from '@/services/authProviders/types'

// The identity provider the app uses. This is the only line to change when switching providers:
// implement AuthProvider (types.ts) in a folder beside firebase/, import it here in place of
// firebaseAuthProvider, and point the backend's token verification at the same provider.
// withDevLogin adds local-development dev login on top, whichever provider that is.
export const authProvider = withDevLogin(firebaseAuthProvider)
