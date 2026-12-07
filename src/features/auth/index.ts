// The auth feature's public surface: what the rest of the app may import (everything else in
// features/auth/ is private; ESLint enforces it).
export { useAuthStore } from '@/features/auth/stores/auth'
export { useMeStore } from '@/features/auth/stores/me'
export { useInactivityTimer } from '@/features/auth/composables/useInactivityTimer'
export type * from '@/features/auth/types/auth'
export type * from '@/features/auth/types/me'
export { apiAuth } from '@/features/auth/services/apiAuth'
