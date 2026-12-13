<script setup lang="ts">
import { PhSkipForward, PhTag, PhUsersThree, PhX } from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'

// What can be done to the ticked rows together. Each action asks first, saying how many rows it
// will change (FR7); that confirmation is the view's.
// it is always there and disabled until a row is ticked, so nothing jumps in when the first one is.
// Each action says what it does in words.
defineProps<{ count: number; matching: number }>()
defineEmits<{
  assign: []
  category: []
  skip: []
  selectAll: []
  clear: []
}>()
</script>

<template>
  <div
    class="rounded-lg border bg-card p-2"
    role="region"
    aria-label="Bulk actions"
    data-testid="bulk-bar"
  >
    <div class="mb-2 flex items-center justify-between gap-2 px-1">
      <p
        class="min-w-0 text-sm"
        :class="count === 0 ? 'text-muted-foreground' : 'font-medium'"
        aria-live="polite"
      >
        {{ count }} selected
      </p>
      <div class="inline-flex shrink-0 overflow-hidden rounded-lg border">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          class="rounded-none"
          :disabled="matching === 0 || count === matching"
          @click="$emit('selectAll')"
        >
          Select all {{ matching }}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          class="rounded-none border-l"
          :disabled="count === 0"
          @click="$emit('clear')"
        >
          <PhX aria-hidden="true" />Clear
        </Button>
      </div>
    </div>
    <div class="grid grid-cols-3 gap-2">
      <Button type="button" size="sm" :disabled="count === 0" @click="$emit('assign')">
        <PhUsersThree aria-hidden="true" />Assign…
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        :disabled="count === 0"
        @click="$emit('category')"
      >
        <PhTag aria-hidden="true" />Category…
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        :disabled="count === 0"
        @click="$emit('skip')"
      >
        <PhSkipForward aria-hidden="true" />Skip
      </Button>
    </div>
  </div>
</template>
