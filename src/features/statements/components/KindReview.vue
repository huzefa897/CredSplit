<script setup lang="ts">
import { Button } from '@/shared/ui/button'
import {
  TRANSACTION_KINDS,
  type StatementRow,
  type TransactionKind,
} from '@/features/statements/types/statement'
import { formatDate } from '@/shared/utils/dates'
import { formatCents } from '@/shared/utils/money'

// Rows whose kind the parser had to guess. Choosing a kind, or confirming the guess, clears it.
defineProps<{ rows: StatementRow[]; busy?: boolean }>()

const emit = defineEmits<{
  confirm: [rowIds: number[]]
  change: [rowId: number, kind: TransactionKind]
}>()
</script>

<template>
  <div class="rounded-lg border">
    <ul class="divide-y">
      <li
        v-for="row in rows"
        :key="row.id"
        class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm"
        :data-kind-row="row.id"
      >
        <div class="min-w-0 flex-1">
          <p class="truncate font-medium">{{ row.description }}</p>
          <p class="text-xs text-muted-foreground">
            {{ formatDate(row.date) }} · {{ formatCents(row.amountCents) }}
          </p>
        </div>
        <label class="flex items-center gap-2">
          <span class="text-xs text-muted-foreground">Kind</span>
          <select
            class="field"
            :value="row.kind"
            :disabled="busy"
            :aria-label="`Kind of ${row.description}`"
            @change="
              emit('change', row.id, ($event.target as HTMLSelectElement).value as TransactionKind)
            "
          >
            <option v-for="k in TRANSACTION_KINDS" :key="k" :value="k">{{ k }}</option>
          </select>
        </label>
        <Button size="sm" variant="outline" :disabled="busy" @click="emit('confirm', [row.id])">
          Confirm {{ row.kind }}
        </Button>
      </li>
    </ul>
    <div v-if="rows.length > 1" class="border-t px-4 py-3">
      <Button
        size="sm"
        :disabled="busy"
        @click="
          emit(
            'confirm',
            rows.map((r) => r.id),
          )
        "
      >
        Confirm all
      </Button>
    </div>
  </div>
</template>
