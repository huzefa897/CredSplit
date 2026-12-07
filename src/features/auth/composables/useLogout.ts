import { useRouter } from 'vue-router'

import { useAuthStore } from '@/features/auth/stores/auth'

// Signs out of the auth provider and returns to the login page. Per-user stores clear themselves
// when the signed-in account changes (see stores/me.ts), so there's nothing to remember here.
export function useLogout() {
  const authStore = useAuthStore()
  const router = useRouter()

  return async function logout() {
    await authStore.logout()
    await router.replace({ name: 'login' })
  }
}
