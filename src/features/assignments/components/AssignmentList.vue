<script setup lang="ts">
import { PhTag } from '@phosphor-icons/vue'
import { computed } from 'vue'

import { Button } from '@/shared/ui/button'
import { formatDate } from '@/shared/utils/dates'
import { formatCents } from '@/shared/utils/money'
import AssignStatusTag from '@/features/assignments/components/AssignStatusTag.vue'
import { describeOwners } from '@/features/assignments/utils/describe'
import type { AssignedRow, Category } from '@/features/assignments/types/assignment'

// The transactions as rows: stacked on a phone, a line each from md up. A tick selects a row
// (shift-click a range) for the bulk bar; clicking the rest of a row opens it to edit.
const props = defineProps<{
  rows: AssignedRow[]
  selected: Set<number>
  participants: { id: string; name: string }[]
  categories: Category[]
  hiddenCount: number
}>()

defineEmits<{ toggle: [id: number, range: boolean]; edit: [id: number]; showMore: [] }>()

const names = computed(() => Object.fromEntries(props.participants.map((p) => [p.id, p.name])))
const categoryName = (id: string | null) => props.categories.find((c) => c.id === id)?.name ?? null
</script>

<template>
  <div>
    <p
      v-if="rows.length === 0"
      class="rounded-lg border p-4 text-sm text-muted-foreground"
      data-testid="list-empty"
    >
      No transactions match.
    </p>
    <ul v-else class="divide-y rounded-lg border">
      <li
        v-for="r in rows"
        :key="r.id"
        class="flex items-start gap-3 p-3"
        :class="r.status === 'suggested' ? 'border-l-2 border-dashed border-l-warning' : ''"
        :data-testid="`row-${r.id}`"
      >
        <span v-if="r.kind === 'payment'" class="mt-1 size-5 shrink-0" aria-hidden="true" />
        <input
          v-else
          type="checkbox"
          class="mt-1 size-5"
          :checked="selected.has(r.id)"
          :aria-label="`Select ${r.description}`"
          @click="$emit('toggle', r.id, ($event as MouseEvent).shiftKey)"
        />
        <div
          class="min-w-0 flex-1 rounded-md text-left"
          :class="r.kind === 'payment' ? '' : 'cursor-pointer'"
          :role="r.kind === 'payment' ? undefined : 'button'"
          :tabindex="r.kind === 'payment' ? undefined : 0"
          :aria-label="r.kind === 'payment' ? undefined : `Edit ${r.description}`"
          @click="r.kind !== 'payment' && $emit('edit', r.id)"
          @keydown.enter.self.prevent="r.kind !== 'payment' && $emit('edit', r.id)"
          @keydown.space.self.prevent="r.kind !== 'payment' && $emit('edit', r.id)"
        >
          <div class="flex items-baseline justify-between gap-2">
            <p class="min-w-0 truncate font-medium">{{ r.description }}</p>
            <p class="font-mono tabular-nums">{{ formatCents(r.amountCents) }}</p>
          </div>
          <p class="text-sm text-muted-foreground">
            {{ formatDate(r.date)
            }}<template v-if="r.cardLast4">
              · <span class="font-mono">••{{ r.cardLast4 }}</span></template
            >
          </p>
          <div class="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <span
              v-if="r.kind === 'payment'"
              class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground"
              >Payment, not split</span
            >
            <AssignStatusTag v-else :status="r.status" />
            <span v-if="r.shares.length">{{ describeOwners(r, names, participants.length) }}</span>
            <span
              v-if="categoryName(r.categoryId)"
              class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs"
            >
              <PhTag class="size-3.5" aria-hidden="true" />{{ categoryName(r.categoryId) }}
            </span>
          </div>
        </div>
      </li>
    </ul>
    <Button
      v-if="hiddenCount > 0"
      type="button"
      variant="outline"
      class="mt-3 w-full"
      @click="$emit('showMore')"
    >
      Show more ({{ hiddenCount }} more)
    </Button>
  </div>
</template>
