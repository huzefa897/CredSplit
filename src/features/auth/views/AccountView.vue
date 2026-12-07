<script setup lang="ts">
import { PhCheck, PhSignOut } from '@phosphor-icons/vue'
import { nextTick, onMounted } from 'vue'

import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonLines from '@/shared/components/common/SkeletonLines.vue'
import { Button } from '@/shared/ui/button'
import { useAutoRetry } from '@/shared/composables/useAutoRetry'
import { useTheme, type ThemePreference } from '@/shared/composables/useTheme'
import { useLogout } from '@/features/auth/composables/useLogout'
import AppLayout from '@/shared/layouts/AppLayout.vue'
import { useMeStore } from '@/features/auth/stores/me'

const meStore = useMeStore()
const logout = useLogout()
const { preference, setPreference } = useTheme()

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

// A radio group is one tab stop; the arrow keys move the choice, as in a native one.
function onThemeKey(event: KeyboardEvent, index: number) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
  if (!step) return
  event.preventDefault()
  const next = THEMES[(index + step + THEMES.length) % THEMES.length]!
  setPreference(next.value)
  const group = (event.currentTarget as HTMLElement).parentElement
  void nextTick(() => group?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus())
}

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
      class="animate-rise-in rounded-lg border glass p-4"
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

    <section class="mt-6" aria-labelledby="theme-label">
      <h2 id="theme-label" class="mb-2 text-sm font-semibold">Appearance</h2>
      <div role="radiogroup" aria-labelledby="theme-label" class="grid grid-cols-3 gap-2">
        <button
          v-for="(theme, index) in THEMES"
          :key="theme.value"
          type="button"
          role="radio"
          :aria-checked="preference === theme.value"
          :tabindex="preference === theme.value ? 0 : -1"
          class="flex min-h-11 items-center justify-center gap-1.5 rounded-md border px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
          :class="
            preference === theme.value
              ? 'border-primary bg-accent text-accent-foreground'
              : 'border-border-strong glass hover:bg-muted'
          "
          @click="setPreference(theme.value)"
          @keydown="onThemeKey($event, index)"
        >
          <PhCheck
            v-if="preference === theme.value"
            class="size-4"
            weight="bold"
            aria-hidden="true"
          />
          {{ theme.label }}
        </button>
      </div>
    </section>

    <Button class="mt-6 w-full sm:w-auto" variant="outline" @click="logout">
      <PhSignOut class="size-4" weight="bold" />
      Log out
    </Button>
  </AppLayout>
</template>
