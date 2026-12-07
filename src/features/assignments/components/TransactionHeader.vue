<script setup lang="ts">
import { computed } from 'vue'

import { formatCents } from '@/shared/utils/money'
import { formatDate } from '@/shared/utils/dates'
import AssignStatusTag from '@/features/assignments/components/AssignStatusTag.vue'
import type { AssignedRow } from '@/features/assignments/types/assignment'

// The top of a card, on both faces: what it is and when, the amount, and its status.
const props = defineProps<{ row: AssignedRow }>()
const isCredit = computed(() => props.row.amountCents < 0)
</script>

<template>
  <div class="flex items-start justify-between gap-3">
    <div class="min-w-0">
      <h2 class="text-lg leading-snug font-semibold break-words">{{ row.description }}</h2>
      <p class="mt-1 text-sm text-muted-foreground">
        {{ formatDate(row.date)
        }}<template v-if="row.cardLast4">
          · <span class="font-mono">••{{ row.cardLast4 }}</span></template
        >
      </p>
    </div>
    <div class="flex shrink-0 flex-col items-end gap-1.5">
      <p
        class="font-mono text-2xl font-semibold tabular-nums"
        :aria-label="`${isCredit ? 'Credit' : 'Charge'} ${formatCents(Math.abs(row.amountCents))}`"
      >
        {{ formatCents(row.amountCents) }}
      </p>
      <AssignStatusTag :status="row.status" />
    </div>
  </div>
</template>
