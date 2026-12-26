<script setup lang="ts">
import { PhCheck, PhCircleNotch, PhWarning } from '@phosphor-icons/vue'

import type { SaveState } from '@/features/assignments/stores/assignments'

// Autosave made visible (FR6): saving, saved, or not saved. Never colour alone.
defineProps<{ state: SaveState }>()
</script>

<template>
  <p
    class="flex min-h-5 min-w-24 shrink-0 items-center justify-end gap-1 text-xs"
    role="status"
    aria-live="polite"
  >
    <template v-if="state === 'saving'">
      <PhCircleNotch class="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
      Saving…
    </template>
    <template v-else-if="state === 'saved'">
      <PhCheck class="size-3.5 text-success" weight="bold" aria-hidden="true" />
      Saved
    </template>
    <template v-else-if="state === 'error'">
      <PhWarning class="size-3.5 text-destructive" weight="bold" aria-hidden="true" />
      Not saved
    </template>
  </p>
</template>
