<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  PhArrowBendUpLeft,
  PhCaretLeft,
  PhCaretRight,
  PhCheck,
  PhSkipForward,
  PhTag,
} from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'
import { formatCents } from '@/shared/utils/money'
import { formatDate } from '@/shared/utils/dates'
import AssignStatusTag from '@/features/assignments/components/AssignStatusTag.vue'
import ShareControl from '@/features/assignments/components/ShareControl.vue'
import { useSwipe } from '@/features/assignments/composables/useSwipe'
import { describeOwners } from '@/features/assignments/utils/describe'
import type { Allocation, AssignedRow, Category } from '@/features/assignments/types/assignment'

// One transaction in focus. Swipe left to skip, right to accept a suggestion (or pick an owner);
// every swipe is also a button, and the keys are in the help (?).
const props = defineProps<{
  row: AssignedRow
  participants: { id: string; name: string }[]
  categories: Category[]
  // "3 of 40" in the queue being worked through.
  place: string
  // The purchase this refund probably reverses, if the statement has one.
  refundOf: AssignedRow | null
  hasPrevious: boolean
  hasNext: boolean
}>()

const emit = defineEmits<{
  assign: [allocation: Allocation, categoryId?: string | null]
  skip: []
  unskip: []
  accept: []
  chooseOwner: []
  chooseCategory: []
  previous: []
  next: []
}>()

const names = computed(() => Object.fromEntries(props.participants.map((p) => [p.id, p.name])))
const owners = computed(() => describeOwners(props.row, names.value, props.participants.length))
const categoryName = computed(
  () => props.categories.find((c) => c.id === props.row.categoryId)?.name ?? null,
)
const isCredit = computed(() => props.row.amountCents < 0)

const swipe = useSwipe({
  left: () => (props.row.status === 'skipped' ? emit('unskip') : emit('skip')),
  // A sheet that opens in the middle of a gesture can be dismissed by the gesture's own click, so
  // it opens once the gesture is over.
  right: () =>
    props.row.status === 'suggested' ? emit('accept') : setTimeout(() => emit('chooseOwner'), 0),
})

const refundAllocation = computed<Allocation | null>(() => {
  const of = props.refundOf
  if (!of || of.shares.length === 0) return null
  return { shares: Object.fromEntries(of.shares.map((s) => [s.memberId, s.shares])) }
})

const drag = ref<HTMLElement | null>(null)
</script>

<template>
  <article
    ref="drag"
    class="glass touch-pan-y rounded-xl border p-4 shadow-sm select-none"
    :class="[
      row.status === 'suggested' ? 'border-dashed border-warning' : '',
      swipe.dragging.value ? '' : 'transition-transform',
    ]"
    :style="{ transform: `translateX(${swipe.offset.value}px)` }"
    :aria-label="`Transaction ${place}`"
    data-testid="assign-card"
    @pointerdown="swipe.down"
    @pointermove="swipe.move"
    @pointerup="swipe.up"
    @pointercancel="swipe.cancel"
  >
    <div class="flex items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>{{ formatDate(row.date) }}</span>
      <span class="font-mono">{{ place }}</span>
    </div>

    <h2 class="mt-2 text-lg leading-snug font-semibold break-words">{{ row.description }}</h2>

    <p
      class="mt-1 font-mono text-3xl font-semibold tabular-nums"
      :aria-label="`${isCredit ? 'Credit' : 'Charge'} ${formatCents(Math.abs(row.amountCents))}`"
    >
      {{ formatCents(row.amountCents) }}
    </p>

    <div class="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <AssignStatusTag :status="row.status" />
      <span v-if="row.cardLast4" class="font-mono text-muted-foreground"
        >••{{ row.cardLast4 }}</span
      >
      <span
        v-if="categoryName"
        class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs"
      >
        <PhTag class="size-3.5" aria-hidden="true" />{{ categoryName }}
      </span>
    </div>

    <p v-if="owners" class="mt-2 text-sm">
      <span class="text-muted-foreground">
        {{ row.status === 'suggested' ? 'Suggested for' : 'Owner' }}:
      </span>
      {{ owners }}
      <span v-if="row.status === 'suggested'" class="text-muted-foreground"
        >(from the card’s default)</span
      >
    </p>

    <div
      v-if="refundOf"
      class="mt-3 rounded-lg border border-dashed border-warning bg-warning-subtle p-3 text-sm"
      data-testid="refund-hint"
    >
      <p>
        <PhArrowBendUpLeft class="mr-1 inline size-4" aria-hidden="true" />
        Looks like a refund of <strong>{{ refundOf.description }}</strong> on
        {{ formatDate(refundOf.date) }}.
      </p>
      <Button
        v-if="refundAllocation"
        type="button"
        size="sm"
        variant="outline"
        class="mt-2"
        @click="emit('assign', refundAllocation, refundOf.categoryId)"
      >
        Same owner and category as that purchase
      </Button>
      <p v-else class="mt-1 text-muted-foreground">That purchase isn’t assigned yet.</p>
    </div>

    <div class="mt-4 space-y-3">
      <Button
        v-if="row.status === 'suggested'"
        type="button"
        class="w-full"
        aria-keyshortcuts="a"
        @click="emit('accept')"
      >
        <PhCheck weight="bold" aria-hidden="true" />
        Accept suggestion
      </Button>
      <ShareControl
        :participants="participants"
        :amount-cents="row.amountCents"
        :current="row.shares"
        @assign="(a) => emit('assign', a)"
      />
      <div class="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          aria-keyshortcuts="c"
          @click="emit('chooseCategory')"
        >
          <PhTag aria-hidden="true" />
          {{ categoryName ? 'Change category' : 'Category' }}
          <kbd class="font-mono text-xs text-muted-foreground" aria-hidden="true">C</kbd>
        </Button>
        <Button
          v-if="row.status === 'skipped'"
          type="button"
          variant="outline"
          @click="emit('unskip')"
        >
          Bring back
        </Button>
        <Button v-else type="button" variant="outline" aria-keyshortcuts="s" @click="emit('skip')">
          <PhSkipForward aria-hidden="true" />
          Skip
          <kbd class="font-mono text-xs text-muted-foreground" aria-hidden="true">S</kbd>
        </Button>
      </div>
    </div>

    <div class="mt-4 flex justify-between border-t pt-3">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        :disabled="!hasPrevious"
        @click="emit('previous')"
      >
        <PhCaretLeft aria-hidden="true" />Previous
      </Button>
      <Button type="button" variant="ghost" size="sm" :disabled="!hasNext" @click="emit('next')">
        Next<PhCaretRight aria-hidden="true" />
      </Button>
    </div>
  </article>
</template>
