<script setup lang="ts">
import { computed, onMounted } from 'vue'

import LoadingRegion from '@/components/common/LoadingRegion.vue'
import SkeletonLines from '@/components/common/SkeletonLines.vue'
import { Button } from '@/components/ui/button'
import { useAutoRetry } from '@/composables/useAutoRetry'
import { useLogout } from '@/composables/useLogout'
import AppLayout from '@/layouts/AppLayout.vue'
import { useMeStore } from '@/stores/me'

// The starting screen: shows that sign-in works and the backend answers (GET /api/v1/me/).
// Replace its content with the project's first real screen.
const meStore = useMeStore()
const logout = useLogout()

const personLabel = computed(() => meStore.me?.name || meStore.me?.email || '')

useAutoRetry(
  () => meStore.status,
  () => void meStore.load(),
  () => meStore.retryable,
)

onMounted(() => {
  void meStore.load()
})
</script>

<template>
  <AppLayout :person-label="personLabel" @logout="logout">
    <h1 class="mb-6 text-2xl font-bold tracking-tight">Home</h1>

    <div
      v-if="meStore.status === 'error'"
      class="rounded-xl border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ meStore.error }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="meStore.load()">Try again</Button>
    </div>

    <section
      v-else-if="meStore.status === 'ready' && meStore.me"
      class="animate-rise-in rounded-xl border p-4 sm:p-6"
    >
      <h2 class="mb-4 font-semibold">You're signed in</h2>
      <dl class="space-y-3 text-sm">
        <div class="flex justify-between gap-4">
          <dt class="text-muted-foreground">Name</dt>
          <dd>{{ meStore.me.name || '—' }}</dd>
        </div>
        <div class="flex justify-between gap-4">
          <dt class="text-muted-foreground">Email</dt>
          <dd class="truncate">{{ meStore.me.email }}</dd>
        </div>
      </dl>
    </section>

    <LoadingRegion v-else label="Loading your account…">
      <SkeletonLines :lines="2" heading card />
    </LoadingRegion>
  </AppLayout>
</template>
