<script setup lang="ts">
import { watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'

import { useInactivityTimer } from '@/features/auth/composables/useInactivityTimer'
import { useAuthStore } from '@/features/auth/stores/auth'
import { useMeStore } from '@/features/auth/stores/me'

const authStore = useAuthStore()
const meStore = useMeStore()
const route = useRoute()
const router = useRouter()

useInactivityTimer()

// The auth provider can end or replace the session outside a logout (signed out or into another
// account in another tab, account disabled, token revoked): either leave protected pages or load
// the new account's profile (the stores have already dropped the previous person's state). The
// provider may go straight from one account to another without signing out in between, and the
// open page won't reload it.
watch(
  () => authStore.user?.id ?? null,
  (userId, previousUserId) => {
    if (previousUserId && userId !== previousUserId) {
      // A response for the previous account is discarded by the store (see load()).
      if (userId && route.meta.requiresAuth) void meStore.load()
    }

    if (!userId && route.meta.requiresAuth) {
      router.replace({ name: 'login' })
    }
  },
)
</script>

<template>
  <RouterView />
</template>
