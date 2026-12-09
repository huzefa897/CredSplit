<script setup lang="ts">
import { PhCaretRight } from '@phosphor-icons/vue'

import StatementStatusTag from '@/features/statements/components/StatementStatusTag.vue'
import type { StatementEntry } from '@/features/home'
import { formatDate } from '@/shared/utils/dates'

defineProps<{ entries: StatementEntry[] }>()
const emit = defineEmits<{ open: [id: string]; people: [id: string] }>()

// A statement people have started to split (or finished) opens its per-person totals, where a
// pencil goes back to the assigning; the others open the statement and its create journey.
const splitting = (s: { status: string; assignmentComplete: boolean }) =>
  s.status === 'assigning' || s.status === 'finalised' || s.assignmentComplete

function choose(statement: { id: string; status: string; assignmentComplete: boolean }) {
  if (splitting(statement)) emit('people', statement.id)
  else emit('open', statement.id)
}
</script>

<template>
  <ul class="divide-y rounded-lg border glass" aria-label="Statements">
    <li v-for="{ statement, groupName } in entries" :key="statement.id" class="flex items-stretch">
      <button
        type="button"
        class="flex min-h-11 min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
        @click="choose(statement)"
      >
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-medium">{{ groupName }}</span>
          <span class="block text-xs text-muted-foreground">
            {{ formatDate(statement.periodStart) }} to {{ formatDate(statement.periodEnd) }}
            <template v-if="statement.accountLast4">
              ·
              <span class="font-mono">••{{ statement.accountLast4 }}</span>
            </template>
          </span>
        </span>
        <StatementStatusTag :status="statement.status" />
        <PhCaretRight
          class="size-4 shrink-0 text-muted-foreground"
          weight="bold"
          aria-hidden="true"
        />
      </button>
    </li>
  </ul>
</template>
