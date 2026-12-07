// App-level sign-in failures. Each auth provider maps its SDK's errors to these, so nothing
// outside services/authProviders/ depends on a provider's error codes.
export type AuthErrorCode =
  // The person closed the provider's popup: not a failure to report.
  | 'cancelled'
  | 'popup-blocked'
  // The email already signed in to this provider another way (e.g. a password).
  | 'account-exists'
  | 'too-many-requests'
  | 'network'
  | 'user-disabled'
  | 'not-configured'
  | 'unknown'

export class AuthError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    message: string = code,
  ) {
    super(message)
    this.name = 'AuthError'
  }
}
