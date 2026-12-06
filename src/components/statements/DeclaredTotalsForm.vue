<script setup lang="ts">
import { reactive, ref } from 'vue'

import { Button } from '@/components/ui/button'
import { parseCents } from '@/utils/money'

// Totals the parser couldn't read from page 1. They are typed from the PDF, recorded as a
// correction, and still checked against the rows.
const props = defineProps<{
  missing: string[]
  busy?: boolean
  error?: string | null
}>()

const emit = defineEmits<{ save: [totals: Record<string, number>] }>()

const LABELS: Record<string, string> = {
  debits: 'Purchases, cash advances & other debits',
  interest: 'Interest charges',
  credits: 'Payments & other credits',
}

const values = reactive<Record<string, string>>({})
const problem = ref<string | null>(null)

function submit() {
  const totals: Record<string, number> = {}
  for (const name of props.missing) {
    const cents = parseCents(values[name] ?? '')
    if (cents === null || cents < 0) {
      problem.value = `Enter ${LABELS[name] ?? name} as dollars and cents, like 1234.50.`
      return
    }
    totals[name] = cents
  }
  problem.value = null
  emit('save', totals)
}
</script>

<template>
  <form class="space-y-3 rounded-xl border p-4" @submit.prevent="submit">
    <p class="text-sm">
      These totals couldn't be read from the PDF. Type them as page 1 of the statement shows them.
    </p>
    <div v-for="name in missing" :key="name">
      <label class="mb-1 block text-xs font-medium" :for="`total-${name}`">
        {{ LABELS[name] ?? name }}
      </label>
      <input
        :id="`total-${name}`"
        v-model="values[name]"
        inputmode="decimal"
        autocomplete="off"
        class="h-8 w-48 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    </div>
    <p v-if="problem ?? error" class="text-sm text-destructive" role="alert">
      {{ problem ?? error }}
    </p>
    <Button type="submit" size="sm" :disabled="busy">Save totals</Button>
  </form>
</template>
