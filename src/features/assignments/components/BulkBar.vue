<script setup lang="ts">
import { PhSkipForward, PhTag, PhUsersThree, PhX } from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'

// What can be done to the ticked rows together. Each action asks first, saying how many rows it
// will change (FR7); that confirmation is the view's.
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
    class="sticky top-2 z-10 mb-3 rounded-lg border bg-card p-3 shadow-sm"
    role="region"
    aria-label="Bulk actions"
    data-testid="bulk-bar"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm font-medium" aria-live="polite">{{ count }} selected</p>
      <div class="flex flex-wrap gap-2">
        <Button type="button" size="sm" @click="$emit('assign')">
          <PhUsersThree aria-hidden="true" />Assign…
        </Button>
        <Button type="button" size="sm" variant="outline" @click="$emit('category')">
          <PhTag aria-hidden="true" />Category…
        </Button>
        <Button type="button" size="sm" variant="outline" @click="$emit('skip')">
          <PhSkipForward aria-hidden="true" />Skip
        </Button>
        <Button
          v-if="count < matching"
          type="button"
          size="sm"
          variant="ghost"
          @click="$emit('selectAll')"
        >
          Select all {{ matching }}
        </Button>
        <Button type="button" size="sm" variant="ghost" @click="$emit('clear')">
          <PhX aria-hidden="true" />Clear
        </Button>
      </div>
    </div>
  </div>
</template>
