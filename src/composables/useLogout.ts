import { useRouter } from 'vue-router'

import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'

// Signs out of the auth provider and clears per-user state. Clear every store that holds a person's data
// here, so the next account never sees it.
export function useLogout() {
  const authStore = useAuthStore()
  const meStore = useMeStore()
  const router = useRouter()

  return async function logout() {
    meStore.clear()
    await authStore.logout()
    await router.replace({ name: 'login' })
  }
}
