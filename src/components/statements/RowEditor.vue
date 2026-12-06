<script setup lang="ts">
import { computed, ref } from 'vue'

import { Button } from '@/components/ui/button'
import { TRANSACTION_KINDS, type TransactionKind } from '@/types/statement'
import { centsToInput, parseCents } from '@/utils/money'

export interface RowValues {
  date: string
  description: string
  amountCents: number
  balanceCents: number | null
  kind: TransactionKind
}

// What the row is now (or a first guess, for a row being added), and what the PDF says on its
// line: an edit must make the row agree with that text.
const props = defineProps<{
  mode: 'edit' | 'add'
  initial: {
    date: string
    description: string
    amountCents: number | null
    balanceCents: number | null
    kind: TransactionKind
  }
  sourceText: string
  busy?: boolean
  // A refusal from the backend, shown inline.
  error?: string | null
}>()

const emit = defineEmits<{ save: [values: RowValues]; cancel: []; remove: [] }>()

const date = ref(props.initial.date)
const description = ref(props.initial.description)
const amount = ref(
  props.initial.amountCents === null ? '' : centsToInput(props.initial.amountCents),
)
const balance = ref(
  props.initial.balanceCents === null ? '' : centsToInput(props.initial.balanceCents),
)
const kind = ref<TransactionKind>(props.initial.kind)
const problem = ref<string | null>(null)

const id = `row-editor-${Math.random().toString(36).slice(2, 8)}`
const shownError = computed(() => problem.value ?? props.error ?? null)

function submit() {
  const amountCents = parseCents(amount.value)
  const balanceCents = balance.value.trim() === '' ? null : parseCents(balance.value)
  if (!date.value) problem.value = 'Enter the date.'
  else if (!description.value.trim()) problem.value = 'Enter a description.'
  else if (amountCents === null || amountCents === 0)
    problem.value = 'Enter the amount as dollars and cents, like 45.90 (or -500.00 for a credit).'
  else if (balance.value.trim() !== '' && balanceCents === null)
    problem.value = 'Enter the balance as dollars and cents, like 1045.90.'
  else {
    problem.value = null
    emit('save', {
      date: date.value,
      description: description.value.trim(),
      amountCents,
      balanceCents,
      kind: kind.value,
    })
  }
}

const inputClass =
  'h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
</script>

<template>
  <form class="space-y-3 rounded-lg bg-muted/40 p-3" @submit.prevent="submit">
    <p class="text-xs text-muted-foreground">
      The PDF says: <code class="break-all">{{ sourceText }}</code>
    </p>
    <div class="grid gap-3 sm:grid-cols-2">
      <div>
        <label class="mb-1 block text-xs font-medium" :for="`${id}-date`">Date</label>
        <input :id="`${id}-date`" v-model="date" type="date" :class="inputClass" />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium" :for="`${id}-kind`">Kind</label>
        <select :id="`${id}-kind`" v-model="kind" :class="inputClass">
          <option v-for="k in TRANSACTION_KINDS" :key="k" :value="k">{{ k }}</option>
        </select>
      </div>
      <div class="sm:col-span-2">
        <label class="mb-1 block text-xs font-medium" :for="`${id}-description`">
          Description
        </label>
        <input
          :id="`${id}-description`"
          v-model="description"
          maxlength="500"
          autocomplete="off"
          :class="inputClass"
        />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium" :for="`${id}-amount`">
          Amount (credits are negative)
        </label>
        <input
          :id="`${id}-amount`"
          v-model="amount"
          inputmode="decimal"
          autocomplete="off"
          :class="inputClass"
        />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium" :for="`${id}-balance`">Balance</label>
        <input
          :id="`${id}-balance`"
          v-model="balance"
          inputmode="decimal"
          autocomplete="off"
          :class="inputClass"
        />
      </div>
    </div>
    <p v-if="shownError" class="text-sm text-destructive" role="alert">{{ shownError }}</p>
    <div class="flex flex-wrap gap-2">
      <Button type="submit" size="sm" :disabled="busy">
        {{ mode === 'add' ? 'Add row' : 'Save changes' }}
      </Button>
      <Button type="button" size="sm" variant="ghost" @click="emit('cancel')">Cancel</Button>
      <Button
        v-if="mode === 'edit'"
        type="button"
        size="sm"
        variant="destructive"
        class="ml-auto"
        :disabled="busy"
        @click="emit('remove')"
      >
        Remove row
      </Button>
    </div>
  </form>
</template>
