<script setup lang="ts">
import { PhXCircle } from '@phosphor-icons/vue'
import { computed, ref } from 'vue'

import RowEditor, { type RowValues } from '@/features/statements/components/RowEditor.vue'
import { Button } from '@/shared/ui/button'
import type {
  RowChanges,
  StatementCheck,
  StatementRow,
} from '@/features/statements/types/statement'
import { formatDate, formatDayHeading } from '@/shared/utils/dates'
import { formatCents } from '@/shared/utils/money'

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

// A heading above the first row of each day, on a phone (the table has a date column elsewhere).
const startsDay = (index: number) =>
  index === 0 || props.rows[index - 1]!.date !== props.rows[index]!.date

// Only the kinds worth a second look get a tag; a purchase is the usual case.
const isUsual = (row: StatementRow) => row.kind === 'purchase'

// The parent closes the editor once the backend accepted the change.
defineExpose({ close: () => (editingId.value = null) })
</script>

<template>
  <div class="overflow-x-auto rounded-lg border glass">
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
        <template v-for="(row, index) in rows" :key="row.id">
          <tr v-if="startsDay(index)" class="md:hidden max-md:block" data-day>
            <th
              scope="rowgroup"
              class="block bg-muted/60 px-3 py-1.5 text-left text-xs font-semibold text-muted-foreground"
            >
              {{ formatDayHeading(row.date) }}
            </th>
          </tr>
          <tr
            :class="[
              'max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-x-3 max-md:px-3 max-md:py-2.5',
              failures.has(row.id) ? 'bg-destructive/5' : '',
            ]"
            :data-row="row.id"
            :data-flagged="failures.has(row.id) || undefined"
          >
            <td data-label="Date" class="px-3 py-2 whitespace-nowrap max-md:hidden">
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
              class="px-3 py-2 max-md:col-start-1 max-md:p-0"
              :class="isUsual(row) ? 'max-md:hidden' : ''"
            >
              <span
                class="inline-block rounded-full border px-2 py-0.5 text-xs capitalize max-md:mt-1"
                :class="
                  isUsual(row)
                    ? 'border-transparent px-0 text-muted-foreground'
                    : 'bg-card font-medium'
                "
              >
                {{ row.kind }}
              </span>
            </td>
            <td
              data-label="Amount"
              class="px-3 py-2 text-right font-mono font-medium whitespace-nowrap tabular-nums max-md:col-start-2 max-md:row-start-1 max-md:p-0"
              :class="row.amountCents < 0 ? 'text-success' : ''"
            >
              {{ formatCents(row.amountCents) }}
            </td>
            <td
              data-label="Balance"
              class="px-3 py-2 text-right font-mono whitespace-nowrap tabular-nums max-md:col-start-2 max-md:row-start-2 max-md:p-0 max-md:text-xs max-md:text-muted-foreground"
              :class="editable || failures.has(row.id) ? '' : 'max-md:hidden'"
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
