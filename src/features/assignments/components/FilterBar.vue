<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { PhFunnel, PhX } from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'
import { centsToInput, parseCents } from '@/shared/utils/money'
import { hasFilters } from '@/features/assignments/utils/filterRows'
import {
  ASSIGN_STATUSES,
  type AssignStatus,
  type Category,
  type RowFilters,
} from '@/features/assignments/types/assignment'

// The list's filters (FR2): status, card, category, amount range, text and date range. Changes
// apply as they are made; the text waits for a pause so each key doesn't redraw the list.
const props = defineProps<{ filters: RowFilters; cards: string[]; categories: Category[] }>()
const emit = defineEmits<{ change: [filters: RowFilters] }>()

const open = ref(hasFilters(props.filters))
const amountProblem = ref<string | null>(null)

const WORDS: Record<AssignStatus, string> = {
  unassigned: 'Unassigned',
  suggested: 'Suggested',
  assigned: 'Assigned',
  skipped: 'Skipped',
}

const status = computed(() => props.filters.status ?? [])

function patch(changes: Partial<RowFilters>) {
  const next: RowFilters = { ...props.filters, ...changes }
  for (const key of Object.keys(next) as (keyof RowFilters)[]) {
    const v = next[key]
    if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) delete next[key]
  }
  emit('change', next)
}

function toggleStatus(s: AssignStatus) {
  patch({
    status: status.value.includes(s) ? status.value.filter((x) => x !== s) : [...status.value, s],
  })
}

let timer: ReturnType<typeof setTimeout> | undefined
function typed(event: Event) {
  const value = (event.target as HTMLInputElement).value
  clearTimeout(timer)
  timer = setTimeout(() => patch({ q: value }), 200)
}

// What is typed in the amount fields, kept as text so a half-typed or wrong amount stays
// visible with its message instead of being wiped.
const texts = ref({
  minAmountCents:
    props.filters.minAmountCents === undefined ? '' : centsToInput(props.filters.minAmountCents),
  maxAmountCents:
    props.filters.maxAmountCents === undefined ? '' : centsToInput(props.filters.maxAmountCents),
})
watch(
  () => [props.filters.minAmountCents, props.filters.maxAmountCents],
  ([min, max]) => {
    if (min === undefined) texts.value.minAmountCents = ''
    if (max === undefined) texts.value.maxAmountCents = ''
  },
)

function amount(which: 'minAmountCents' | 'maxAmountCents') {
  const text = texts.value[which].trim()
  if (text === '') {
    amountProblem.value = null
    patch({ [which]: undefined })
    return
  }
  const cents = parseCents(text)
  if (cents === null) {
    amountProblem.value = 'Enter an amount such as 12.50.'
    return
  }
  amountProblem.value = null
  patch({ [which]: cents })
}
</script>

<template>
  <section aria-label="Filters">
    <div class="flex items-center gap-2">
      <label class="sr-only" for="filter-q">Search transactions</label>
      <input
        id="filter-q"
        class="field min-w-0 flex-1"
        type="search"
        placeholder="Search description"
        :value="filters.q ?? ''"
        @input="typed"
      />
      <Button type="button" variant="outline" :aria-expanded="open" @click="open = !open">
        <PhFunnel aria-hidden="true" />
        Filters
      </Button>
      <Button
        v-if="hasFilters(filters)"
        type="button"
        variant="ghost"
        aria-label="Clear filters"
        @click="emit('change', {})"
      >
        <PhX aria-hidden="true" />
        Clear
      </Button>
    </div>

    <div v-if="open" class="mt-3 space-y-3 rounded-lg border p-3">
      <fieldset>
        <legend class="mb-1 text-sm font-medium">Status</legend>
        <div class="flex flex-wrap gap-2">
          <Button
            v-for="s in ASSIGN_STATUSES"
            :key="s"
            type="button"
            size="sm"
            :variant="status.includes(s) ? 'default' : 'outline'"
            :aria-pressed="status.includes(s)"
            @click="toggleStatus(s)"
          >
            {{ WORDS[s] }}
          </Button>
        </div>
      </fieldset>

      <div class="grid grid-cols-2 gap-3">
        <label class="block text-sm">
          Card
          <select
            class="field mt-1 w-full"
            :value="filters.card ?? ''"
            @change="patch({ card: ($event.target as HTMLSelectElement).value })"
          >
            <option value="">Any card</option>
            <option v-for="c in cards" :key="c" :value="c">••{{ c }}</option>
          </select>
        </label>
        <label class="block text-sm">
          Category
          <select
            class="field mt-1 w-full"
            :value="filters.category ?? ''"
            @change="patch({ category: ($event.target as HTMLSelectElement).value })"
          >
            <option value="">Any category</option>
            <option value="none">No category</option>
            <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </label>
        <label class="block text-sm">
          Amount from
          <input
            class="field mt-1 w-full font-mono"
            inputmode="decimal"
            placeholder="0.00"
            v-model="texts.minAmountCents"
            @change="amount('minAmountCents')"
          />
        </label>
        <label class="block text-sm">
          Amount to
          <input
            class="field mt-1 w-full font-mono"
            inputmode="decimal"
            placeholder="0.00"
            v-model="texts.maxAmountCents"
            @change="amount('maxAmountCents')"
          />
        </label>
        <label class="block text-sm">
          From
          <input
            class="field mt-1 w-full"
            type="date"
            :value="filters.from ?? ''"
            @change="patch({ from: ($event.target as HTMLInputElement).value })"
          />
        </label>
        <label class="block text-sm">
          To
          <input
            class="field mt-1 w-full"
            type="date"
            :value="filters.to ?? ''"
            @change="patch({ to: ($event.target as HTMLInputElement).value })"
          />
        </label>
      </div>
      <p v-if="amountProblem" class="text-sm text-destructive" role="alert">{{ amountProblem }}</p>
    </div>
  </section>
</template>
