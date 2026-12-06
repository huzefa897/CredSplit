<script setup lang="ts">
import { PhCheckCircle, PhCircleHalf, PhLockSimple, PhWarning } from '@phosphor-icons/vue'
import { computed } from 'vue'

import type { StatementStatus } from '@/types/statement'

const props = defineProps<{ status: StatementStatus }>()

// Colour never stands alone: each status has its own glyph and its word.
const LOOKS = {
  in_review: { word: 'In review', icon: PhWarning, tone: 'border-warning/40 text-warning' },
  verified: {
    word: 'Verified',
    icon: PhCheckCircle,
    tone: 'border-transparent bg-success-solid text-success-solid-foreground',
  },
  assigning: {
    word: 'Assigning',
    icon: PhCircleHalf,
    tone: 'border-transparent bg-info-solid text-info-solid-foreground',
  },
  finalised: { word: 'Finalised', icon: PhLockSimple, tone: 'border-border text-muted-foreground' },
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
