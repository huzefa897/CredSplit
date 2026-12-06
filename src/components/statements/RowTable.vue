<script setup lang="ts">
import { PhXCircle } from '@phosphor-icons/vue'
import { computed, ref } from 'vue'

import RowEditor, { type RowValues } from '@/components/statements/RowEditor.vue'
import { Button } from '@/components/ui/button'
import type { RowChanges, StatementCheck, StatementRow } from '@/types/statement'
import { formatDate } from '@/utils/dates'
import { formatCents } from '@/utils/money'

const props = defineProps<{
  rows: StatementRow[]
  checks: StatementCheck[]
  // Rows can be corrected only while the statement is in review.
  editable?: boolean
  busy?: boolean
  // The backend's refusal of the last correction, shown inside the open editor.
  error?: string | null
}>()

const emit = defineEmits<{
  edit: [rowId: number, changes: RowChanges]
  remove: [rowId: number]
}>()

const editingId = ref<number | null>(null)

// Which checks each row fails, so a flagged row says why.
const failures = computed(() => {
  const byRow = new Map<number, string[]>()
  for (const check of props.checks) {
    if (check.passed) continue
    for (const id of check.rowIds) byRow.set(id, [...(byRow.get(id) ?? []), check.name])
  }
  return byRow
})

const CHECK_WORDS: Record<string, string> = {
  balance_chain: 'balance',
  statement_arithmetic: 'totals',
  declared_totals: 'declared totals',
  coverage: 'not in the PDF',
  row_sanity: 'differs from the PDF',
}

function startEdit(row: StatementRow) {
  editingId.value = row.id
}

function changesOf(row: StatementRow, values: RowValues): RowChanges {
  const changes: RowChanges = {}
  if (values.date !== row.date) changes.date = values.date
  if (values.description !== row.description) changes.description = values.description
  if (values.amountCents !== row.amountCents) changes.amountCents = values.amountCents
  if (values.balanceCents !== row.balanceCents) changes.balanceCents = values.balanceCents
  if (values.kind !== row.kind) changes.kind = values.kind
  return changes
}

function save(row: StatementRow, values: RowValues) {
  const changes = changesOf(row, values)
  if (Object.keys(changes).length === 0) editingId.value = null
  else emit('edit', row.id, changes)
}

// The parent closes the editor once the backend accepted the change.
defineExpose({ close: () => (editingId.value = null) })
</script>

<template>
  <div class="overflow-x-auto rounded-lg border bg-card">
    <!-- One table everywhere; on a phone each row becomes a small card (date, description and
         kind on the left, amount and balance on the right) and the header row is for screen
         readers only. -->
    <table class="w-full text-sm max-md:block">
      <caption class="sr-only">
        Transactions read from the statement
      </caption>
      <thead class="border-b bg-muted text-left text-xs text-muted-foreground max-md:sr-only">
        <tr>
          <th scope="col" class="px-3 py-2 font-medium">Date</th>
          <th scope="col" class="px-3 py-2 font-medium">Description</th>
          <th scope="col" class="px-3 py-2 font-medium">Kind</th>
          <th scope="col" class="px-3 py-2 text-right font-medium">Amount</th>
          <th scope="col" class="px-3 py-2 text-right font-medium">Balance</th>
          <th v-if="editable" scope="col" class="px-3 py-2">
            <span class="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody class="divide-y max-md:block">
        <template v-for="row in rows" :key="row.id">
          <tr
            :class="[
              'max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-x-3 max-md:px-3 max-md:py-2.5',
              failures.has(row.id) ? 'bg-destructive/5' : '',
            ]"
            :data-row="row.id"
            :data-flagged="failures.has(row.id) || undefined"
          >
            <td
              data-label="Date"
              class="px-3 py-2 whitespace-nowrap max-md:col-start-1 max-md:p-0 max-md:text-xs max-md:text-muted-foreground"
            >
              {{ formatDate(row.date) }}
            </td>
            <td data-label="Description" class="px-3 py-2 max-md:col-start-1 max-md:p-0">
              {{ row.description }}
              <span v-if="row.origin === 'added'" class="ml-1 text-xs text-muted-foreground">
                (added)
              </span>
              <p
                v-if="failures.has(row.id)"
                class="mt-1 flex items-center gap-1 text-xs text-destructive"
              >
                <PhXCircle class="size-3.5 shrink-0" weight="bold" aria-hidden="true" />
                Check failed:
                {{
                  failures
                    .get(row.id)!
                    .map((n) => CHECK_WORDS[n] ?? n)
                    .join(', ')
                }}
              </p>
            </td>
            <td
              data-label="Kind"
              class="px-3 py-2 max-md:col-start-1 max-md:p-0 max-md:text-xs max-md:text-muted-foreground"
            >
              {{ row.kind }}
            </td>
            <td
              data-label="Amount"
              class="px-3 py-2 text-right font-mono whitespace-nowrap tabular-nums max-md:col-start-2 max-md:row-span-2 max-md:row-start-1 max-md:p-0"
            >
              {{ formatCents(row.amountCents) }}
            </td>
            <td
              data-label="Balance"
              class="px-3 py-2 text-right font-mono whitespace-nowrap tabular-nums max-md:col-start-2 max-md:row-start-3 max-md:p-0 max-md:text-xs max-md:text-muted-foreground"
            >
              {{ row.balanceCents === null ? '' : formatCents(row.balanceCents) }}
            </td>
            <td
              v-if="editable"
              data-label="Actions"
              class="px-3 py-2 text-right max-md:col-span-2 max-md:p-0 max-md:text-left"
            >
              <Button
                size="sm"
                variant="ghost"
                :aria-label="`Edit ${row.description}`"
                :disabled="busy"
                @click="startEdit(row)"
              >
                Edit
              </Button>
            </td>
          </tr>
          <tr
            v-if="failures.has(row.id) && editingId !== row.id"
            :data-pdf-line="row.id"
            class="max-md:block"
          >
            <td :colspan="editable ? 6 : 5" class="bg-destructive/5 px-3 pb-2 text-xs max-md:block">
              <span class="text-muted-foreground">The PDF says:</span>
              <code class="ml-1 font-mono break-all">{{ row.sourceText }}</code>
            </td>
          </tr>
          <tr v-if="editingId === row.id" class="max-md:block">
            <td :colspan="editable ? 6 : 5" class="px-3 pb-3 max-md:block">
              <RowEditor
                mode="edit"
                :initial="{
                  date: row.date,
                  description: row.description,
                  amountCents: row.amountCents,
                  balanceCents: row.balanceCents,
                  kind: row.kind,
                }"
                :source-text="row.sourceText"
                :busy="busy"
                :error="error"
                @save="(values) => save(row, values)"
                @cancel="editingId = null"
                @remove="emit('remove', row.id)"
              />
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>
