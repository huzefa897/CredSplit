<script setup lang="ts">
import { PhCircle, PhCheckCircle, PhSkipForward, PhSparkle } from '@phosphor-icons/vue'
import { computed } from 'vue'

import type { AssignStatus } from '@/features/assignments/types/assignment'

const props = defineProps<{ status: AssignStatus }>()

// Colour never stands alone: each state has its own glyph and word. A suggestion is the unconfirmed
// look: a dashed amber outline, the glyph and "Suggested".
const LOOKS = {
  unassigned: { word: 'Unassigned', icon: PhCircle, tone: 'border-border text-muted-foreground' },
  suggested: {
    word: 'Suggested',
    icon: PhSparkle,
    tone: 'border-dashed border-warning bg-warning-subtle text-foreground',
  },
  assigned: { word: 'Assigned', icon: PhCheckCircle, tone: 'border-success/40 text-success' },
  skipped: { word: 'Skipped', icon: PhSkipForward, tone: 'border-border-strong text-foreground' },
} as const

const look = computed(() => LOOKS[props.status])
</script>

<template>
  <span
    class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap"
    :class="look.tone"
  >
    <component :is="look.icon" class="size-3.5" weight="bold" aria-hidden="true" />
    {{ look.word }}
  </span>
</template>
