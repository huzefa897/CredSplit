<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { PhArrowBendUpLeft, PhArrowRight, PhCaretLeft, PhCheck, PhTag } from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'
import { formatDate } from '@/shared/utils/dates'
import ShareControl from '@/features/assignments/components/ShareControl.vue'
import SplitByShares from '@/features/assignments/components/SplitByShares.vue'
import TransactionHeader from '@/features/assignments/components/TransactionHeader.vue'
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

const swipe = useSwipe({
  left: () => splitting.value || (props.row.status === 'skipped' ? emit('unskip') : emit('skip')),
  // A sheet that opens in the middle of a gesture can be dismissed by the gesture's own click, so
  // it opens once the gesture is over.
  right: () =>
    splitting.value ||
    (props.row.status === 'suggested' ? emit('accept') : setTimeout(() => emit('chooseOwner'), 0)),
})

const refundAllocation = computed<Allocation | null>(() => {
  const of = props.refundOf
  if (!of || of.shares.length === 0) return null
  return { shares: Object.fromEntries(of.shares.map((s) => [s.memberId, s.shares])) }
})

const drag = ref<HTMLElement | null>(null)

// The card flips over to the split-by-shares view; a new card starts back on the quick buttons.
// The back is kept in the page just long enough to flip away, then dropped.
const FLIP_MS = 500
const splitting = ref(false)
// Tall enough that the split table and its buttons show whole for this many people (the list scrolls
// past a handful); the front is given the same height so the card never changes size when it turns.
const cardMinHeight = computed(
  () => `min(calc(19rem + ${props.participants.length} * 3.25rem), 34rem)`,
)
const backMounted = ref(false)
let unmount: ReturnType<typeof setTimeout> | undefined
watch(splitting, (on) => {
  clearTimeout(unmount)
  if (on) backMounted.value = true
  else unmount = setTimeout(() => (backMounted.value = false), FLIP_MS)
})
watch(
  () => props.row.id,
  () => {
    splitting.value = false
  },
)
onBeforeUnmount(() => clearTimeout(unmount))
</script>

<template>
  <article
    ref="drag"
    class="touch-pan-y select-none [perspective:1400px]"
    :class="swipe.dragging.value ? '' : 'transition-transform'"
    :style="{ transform: `translateX(${swipe.offset.value}px)` }"
    aria-label="Transaction"
    data-testid="assign-card"
    @pointerdown="swipe.down"
    @pointermove="swipe.move"
    @pointerup="swipe.up"
    @pointercancel="swipe.cancel"
  >
    <!-- The front sets the card's size; the back sits exactly over it (and its list scrolls inside if there are many people), so the card never changes size when it turns. -->
    <div
      class="relative transition-transform duration-500 ease-in-out [transform-style:preserve-3d] motion-reduce:transition-none"
      :class="splitting ? '[transform:rotateY(180deg)]' : ''"
    >
      <div
        class="face flex flex-col rounded-xl border bg-card p-4 shadow-sm"
        :class="row.status === 'suggested' ? 'border-dashed border-warning' : ''"
        :style="{ minHeight: cardMinHeight }"
        :inert="splitting ? true : undefined"
        :aria-hidden="splitting ? true : undefined"
      >
        <TransactionHeader :row="row" />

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

        <div class="mt-4 flex flex-1 flex-col justify-center space-y-3 border-t pt-4">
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
          <h3 class="text-sm font-medium">Assign to</h3>
          <ShareControl
            external-split
            :participants="participants"
            :amount-cents="row.amountCents"
            :current="row.shares"
            @assign="(a) => emit('assign', a)"
            @split="splitting = true"
          >
            <template #aside>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-keyshortcuts="c"
                @click="emit('chooseCategory')"
              >
                <PhTag aria-hidden="true" />
                {{ categoryName ?? 'Category' }}
              </Button>
            </template>
          </ShareControl>
        </div>

        <div class="mt-4 flex items-center justify-between border-t pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            :disabled="!hasPrevious"
            @click="emit('previous')"
          >
            <PhCaretLeft aria-hidden="true" />Previous
          </Button>
          <div class="flex items-center gap-2">
            <Button
              v-if="row.status === 'skipped'"
              type="button"
              variant="ghost"
              @click="emit('unskip')"
            >
              Bring back
            </Button>
            <Button
              v-else
              type="button"
              variant="ghost"
              aria-keyshortcuts="s"
              @click="emit('skip')"
            >
              Skip
            </Button>
            <Button type="button" :disabled="!hasNext" @click="emit('next')">
              Next<PhArrowRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      <div
        v-if="backMounted"
        class="face absolute inset-0 flex flex-col overflow-hidden rounded-xl border bg-card p-4 shadow-sm [transform:rotateY(180deg)]"
        :inert="!splitting ? true : undefined"
        :aria-hidden="!splitting ? true : undefined"
      >
        <TransactionHeader :row="row" />
        <div class="mt-3 min-h-0 flex-1 border-t pt-3">
          <SplitByShares
            :participants="participants"
            :amount-cents="row.amountCents"
            :current="row.shares"
            @assign="
              (a) => {
                splitting = false
                emit('assign', a)
              }
            "
            @back="splitting = false"
          />
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
.face {
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}
</style>
