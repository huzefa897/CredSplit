<script setup lang="ts">
import { PhSignOut } from '@phosphor-icons/vue'
import { onMounted } from 'vue'

import LoadingRegion from '@/components/common/LoadingRegion.vue'
import SkeletonLines from '@/components/common/SkeletonLines.vue'
import { Button } from '@/components/ui/button'
import { useAutoRetry } from '@/composables/useAutoRetry'
import { useLogout } from '@/composables/useLogout'
import AppLayout from '@/layouts/AppLayout.vue'
import { useMeStore } from '@/stores/me'

const meStore = useMeStore()
const logout = useLogout()

useAutoRetry(
  () => meStore.status,
  () => void meStore.load(),
  () => meStore.retryable,
)

onMounted(() => void meStore.load())
</script>

<template>
  <AppLayout>
    <h1 class="mb-6 text-2xl font-semibold tracking-tight">Account</h1>

    <div
      v-if="meStore.status === 'error'"
      class="rounded-lg border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ meStore.error }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="meStore.load()">Try again</Button>
    </div>

    <section
      v-else-if="meStore.status === 'ready' && meStore.me"
      class="animate-rise-in rounded-lg border bg-card p-4"
      aria-label="Signed in as"
    >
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

    <Button class="mt-6 w-full sm:w-auto" variant="outline" @click="logout">
      <PhSignOut class="size-4" weight="bold" />
      Log out
    </Button>
  </AppLayout>
</template>
