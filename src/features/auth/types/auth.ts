// The signed-in identity from the auth provider (services/authProviders). `id` is the provider's
// user id and `email` the account's; the backend's own record of the person comes from
// /api/v1/me/ (types/me.ts).
export interface AuthUser {
  id: string
  email: string
}
