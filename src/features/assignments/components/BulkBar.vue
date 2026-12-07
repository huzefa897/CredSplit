<script setup lang="ts">
import { PhSkipForward, PhTag, PhUsersThree, PhX } from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'

// What can be done to the ticked rows together. Each action asks first, saying how many rows it
// will change (FR7); that confirmation is the view's. It sits in the row with the view toggle, so
// it is compact: a count and four icon buttons. It is always there and disabled until a row is
// ticked, so nothing jumps in when the first one is.
defineProps<{ count: number }>()
defineEmits<{
  assign: []
  category: []
  skip: []
  clear: []
}>()
</script>

<template>
  <div
    class="flex min-w-0 flex-wrap items-center gap-1"
    role="region"
    aria-label="Bulk actions"
    data-testid="bulk-bar"
  >
    <p
      class="px-1 text-sm font-medium"
      :class="count === 0 ? 'text-muted-foreground' : ''"
      aria-live="polite"
    >
      {{ count }}<span class="sr-only sm:not-sr-only"> selected</span>
    </p>
    <div class="inline-flex overflow-hidden rounded-lg border bg-card">
      <Button
        type="button"
        size="icon"
        class="min-h-11 min-w-11 rounded-none border-0"
        :disabled="count === 0"
        aria-label="Assign…"
        title="Assign…"
        @click="$emit('assign')"
      >
        <PhUsersThree class="size-5" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        class="min-h-11 min-w-11 rounded-none border-0 border-l"
        :disabled="count === 0"
        aria-label="Category…"
        title="Category…"
        @click="$emit('category')"
      >
        <PhTag class="size-5" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        class="min-h-11 min-w-11 rounded-none border-0 border-l"
        :disabled="count === 0"
        aria-label="Skip"
        title="Skip"
        @click="$emit('skip')"
      >
        <PhSkipForward class="size-5" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        class="min-h-11 min-w-11 rounded-none border-0 border-l"
        :disabled="count === 0"
        aria-label="Clear"
        title="Clear the selection"
        @click="$emit('clear')"
      >
        <PhX class="size-5" aria-hidden="true" />
      </Button>
    </div>
  </div>
</template>
