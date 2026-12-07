<script setup lang="ts">
import type { Correction } from '@/features/statements/types/statement'
import { formatDateTime } from '@/shared/utils/dates'

defineProps<{ corrections: Correction[] }>()

const ACTION: Record<Correction['action'], string> = {
  edit: 'Edited',
  add: 'Added a row',
  remove: 'Removed a row',
  total: 'Set a declared total',
  kind: 'Confirmed a kind',
}
</script>

<template>
  <ul class="divide-y rounded-lg border text-sm" aria-label="Corrections">
    <li v-for="c in corrections" :key="c.id" class="flex flex-wrap gap-x-3 px-4 py-2">
      <span class="flex-1">
        {{ ACTION[c.action] }}<template v-if="c.field"> ({{ c.field }})</template>
      </span>
      <span class="text-muted-foreground">{{ c.actorName }}</span>
      <span class="text-xs text-muted-foreground">{{ formatDateTime(c.at) }}</span>
    </li>
  </ul>
</template>
