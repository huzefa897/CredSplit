<script setup lang="ts">
import { PhSignOut } from '@phosphor-icons/vue'
import { RouterLink } from 'vue-router'

import { Button } from '@/components/ui/button'

defineProps<{
  // Who is signed in, shown in the header; empty while it loads.
  personLabel?: string
}>()

const emit = defineEmits<{ logout: [] }>()

const appName = import.meta.env.VITE_APP_NAME || 'App'
</script>

<template>
  <div class="min-h-screen bg-background">
    <header class="border-b">
      <div class="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4">
        <nav class="flex items-center gap-4">
          <RouterLink to="/" class="font-semibold">{{ appName }}</RouterLink>
          <RouterLink
            to="/groups"
            class="text-sm text-muted-foreground hover:text-foreground"
            active-class="text-foreground"
          >
            Groups
          </RouterLink>
        </nav>

        <div class="flex items-center gap-3">
          <span v-if="personLabel" class="truncate text-sm text-muted-foreground">
            {{ personLabel }}
          </span>
          <Button variant="outline" size="sm" @click="emit('logout')">
            <PhSignOut class="size-4" weight="bold" />
            Log out
          </Button>
        </div>
      </div>
    </header>

    <main class="mx-auto max-w-5xl animate-page-in px-4 py-8">
      <slot />
    </main>
  </div>
</template>
