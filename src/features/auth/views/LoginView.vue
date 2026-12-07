<script setup lang="ts">
import { PhLockSimple } from '@phosphor-icons/vue'
import { defineAsyncComponent, onMounted } from 'vue'
import { useRouter } from 'vue-router'

import GoogleSignInButton from '@/features/auth/components/GoogleSignInButton.vue'
import AuthLayout from '@/shared/layouts/AuthLayout.vue'
import { useAuthStore } from '@/features/auth/stores/auth'

const authStore = useAuthStore()
const router = useRouter()

// Local development only: a production build drops it (import.meta.env.DEV is false).
const DevSignInButton = import.meta.env.DEV
  ? defineAsyncComponent(() => import('@/features/auth/components/DevSignInButton.vue'))
  : null
const devLoginEmail = DevSignInButton ? authStore.devLoginEmail() : null

onMounted(() => {
  authStore.clearError()
})

async function handleGoogleSignIn() {
  try {
    await authStore.signIn('google')
  } catch {
    // authStore.error is shown under the button
    return
  }

  // Not signed in when the person closed the provider's window.
  if (authStore.isAuthenticated) {
    await router.replace({ name: 'home' })
  }
}

async function handleDevSignIn() {
  authStore.signInAsDev()
  await router.replace({ name: 'home' })
}
</script>

<template>
  <AuthLayout>
    <header class="mb-6 text-center">
      <h1 class="text-2xl font-semibold tracking-tight">Welcome back</h1>
      <p class="mt-1 text-sm text-muted-foreground">Sign in to split your card expenses.</p>
    </header>

    <p
      v-if="authStore.loginNotice"
      class="mb-6 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
      role="alert"
    >
      {{ authStore.loginNotice }}
    </p>

    <GoogleSignInButton
      v-if="authStore.signInMethods.includes('google')"
      :loading="authStore.loading"
      :error="authStore.error"
      @sign-in="handleGoogleSignIn"
    />

    <component
      :is="DevSignInButton"
      v-if="DevSignInButton && devLoginEmail"
      :email="devLoginEmail"
      @sign-in="handleDevSignIn"
    />

    <p class="mt-6 flex items-start justify-center gap-2 text-center text-sm text-muted-foreground">
      <PhLockSimple class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      Sign in with the Google account an administrator added.
    </p>
  </AuthLayout>
</template>
