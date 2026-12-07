<script setup lang="ts">
import type { Statement } from '@/features/statements/types/statement'
import { formatDate } from '@/shared/utils/dates'

defineProps<{ statements: Statement[] }>()
const emit = defineEmits<{ open: [id: string] }>()

const STATUS: Record<Statement['status'], string> = {
  in_review: 'In review',
  verified: 'Verified',
  assigning: 'Assigning',
  finalised: 'Finalised',
}
</script>

<template>
  <ul class="divide-y rounded-lg border" aria-label="Statements">
    <li v-for="s in statements" :key="s.id">
      <button
        type="button"
        class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40"
        @click="emit('open', s.id)"
      >
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-medium">
            {{ formatDate(s.periodStart) }} to {{ formatDate(s.periodEnd) }}
          </span>
          <span class="block text-xs text-muted-foreground">
            <template v-if="s.accountLast4">••{{ s.accountLast4 }} · </template>
            {{ s.rowCount }} transactions
          </span>
        </span>
        <span class="text-xs text-muted-foreground">{{ STATUS[s.status] }}</span>
      </button>
    </li>
  </ul>
</template>
