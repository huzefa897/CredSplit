// The backend's view of the signed-in person (GET /api/v1/me/). Add fields here as the backend's
// MeSerializer gains them.
export interface Me {
  id: number
  // The person's name as set in admin; empty when nobody has set it.
  name: string
  // The Google account they sign in with.
  email: string
}
