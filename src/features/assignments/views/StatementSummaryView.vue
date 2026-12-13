<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PhCaretRight, PhCheckCircle, PhPencilSimple, PhWarning } from '@phosphor-icons/vue'

import { useAssignmentsStore } from '@/features/assignments/stores/assignments'
import { formatMonth } from '@/features/assignments/utils/month'
import BackBar from '@/shared/components/layout/BackBar.vue'
import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonRows from '@/shared/components/common/SkeletonRows.vue'
import { Button, buttonVariants } from '@/shared/ui/button'
import AppLayout from '@/shared/layouts/AppLayout.vue'
import { formatDate } from '@/shared/utils/dates'
import { formatCents } from '@/shared/utils/money'

// Where the create journey ends: every transaction assigned, and what each person owes for the
// statement's month. No stepper here: the journey is over. The pencil opens the edit view (`assignment-edit`), apart from the journey. The backend works the totals out from the stored shares.
const route = useRoute()
const router = useRouter()
const store = useAssignmentsStore()
const id = computed(() => String(route.params.id))
const summary = computed(() => store.summary)

const left = computed(() => {
  const p = summary.value?.progress
  return p ? p.total - p.assigned : 0
})

// Opening balance, payments (they lower it), what was bought and charged, and the closing
// balance the card shows: the first three add up to the last.
const reconciliation = computed(() => {
  const s = summary.value
  if (!s || s.openingBalanceCents === null || s.closingBalanceCents === null) return []
  return [
    { label: 'Previous balance', cents: s.openingBalanceCents },
    { label: 'Payments', cents: s.paymentsCents },
    { label: 'Purchases and charges', cents: s.spentCents },
    { label: 'Closing balance', cents: s.closingBalanceCents, strong: true },
  ]
})

onMounted(() => void store.loadSummary(id.value))
</script>

<template>
  <AppLayout>
    <template #bar>
      <BackBar label="Back to your statements" @back="router.push({ name: 'statements' })" />
    </template>

    <LoadingRegion v-if="store.summaryStatus === 'loading' && !summary" label="Loading the summary">
      <SkeletonRows :rows="3" bordered />
    </LoadingRegion>

    <div
      v-else-if="store.summaryStatus === 'error'"
      class="rounded-lg border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ store.summaryError }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="store.loadSummary(id)">
        Try again
      </Button>
    </div>

    <template v-else-if="summary">
      <div class="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight">
            {{ summary.complete ? 'Complete' : formatMonth(summary.month) }}
          </h1>
          <p class="text-sm text-muted-foreground" data-testid="month">
            {{ formatMonth(summary.month) }} · {{ formatDate(summary.periodStart) }} to
            {{ formatDate(summary.periodEnd) }}
          </p>
        </div>
        <RouterLink
          :class="buttonVariants({ size: 'icon', variant: 'outline' })"
          :to="{ name: 'assignment-edit', params: { id } }"
          aria-label="Edit assignments"
          title="Edit assignments"
          data-testid="edit-assignments"
        >
          <PhPencilSimple aria-hidden="true" />
        </RouterLink>
      </div>

      <p
        v-if="summary.complete"
        class="mb-4 flex items-center gap-2 rounded-lg border border-success bg-success-subtle p-3 text-sm font-medium"
        data-testid="complete"
      >
        <PhCheckCircle class="size-5 text-success" weight="fill" aria-hidden="true" />
        Every transaction is assigned.
      </p>
      <div
        v-else
        class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-warning bg-warning-subtle p-3 text-sm"
        data-testid="incomplete"
      >
        <span class="flex items-center gap-2">
          <PhWarning class="size-5" aria-hidden="true" />
          {{ left }} {{ left === 1 ? 'transaction is' : 'transactions are' }} not assigned yet, so
          these totals are not final.
        </span>
        <RouterLink
          :class="buttonVariants({ size: 'sm', variant: 'outline' })"
          :to="{ name: 'assign', params: { id } }"
        >
          Keep assigning
        </RouterLink>
      </div>

      <h2 class="mb-2 text-sm font-semibold">Each person’s statement</h2>
      <ul class="divide-y rounded-lg border glass" aria-label="People">
        <li v-for="p in summary.people" :key="p.memberId">
          <RouterLink
            class="flex min-h-11 items-center gap-3 px-4 py-3 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            :to="{ name: 'person-statement', params: { id, memberId: p.memberId } }"
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium">{{ p.name }}</span>
              <span class="block text-xs text-muted-foreground">
                {{ p.rowCount }} {{ p.rowCount === 1 ? 'transaction' : 'transactions' }}
              </span>
            </span>
            <span class="font-mono text-sm tabular-nums">{{ formatCents(p.totalCents) }}</span>
            <PhCaretRight class="size-4 text-muted-foreground" weight="bold" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>
      <p v-if="summary.paymentsCents !== 0" class="mt-3 text-xs text-muted-foreground">
        Payments to the card ({{ formatCents(-summary.paymentsCents) }}) are not expenses and are
        left out of these totals.
      </p>

      <!-- Why the people's totals are not the card's balance: the card's own arithmetic. -->
      <template v-if="summary.openingBalanceCents !== null && summary.closingBalanceCents !== null">
        <h2 class="mt-6 mb-2 text-sm font-semibold">How this matches the card</h2>
        <dl
          class="divide-y rounded-lg border glass text-sm"
          aria-label="Card reconciliation"
          data-testid="reconciliation"
        >
          <div
            v-for="line in reconciliation"
            :key="line.label"
            class="flex justify-between gap-3 px-4 py-2.5"
            :class="line.strong && 'font-semibold'"
          >
            <dt>{{ line.label }}</dt>
            <dd class="font-mono tabular-nums">{{ formatCents(line.cents) }}</dd>
          </div>
        </dl>
        <p class="mt-2 text-xs text-muted-foreground">
          The totals above add up the “Purchases and charges” line. The payment settles last
          statement’s balance, so it is not split.
        </p>
      </template>
    </template>
  </AppLayout>
</template>
