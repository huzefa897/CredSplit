<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useAssignmentsStore } from '@/features/assignments/stores/assignments'
import { formatMonth } from '@/features/assignments/utils/month'
import BackBar from '@/shared/components/layout/BackBar.vue'
import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonRows from '@/shared/components/common/SkeletonRows.vue'
import { Button } from '@/shared/ui/button'
import AppLayout from '@/shared/layouts/AppLayout.vue'
import { formatDate } from '@/shared/utils/dates'
import { formatCents } from '@/shared/utils/money'

// One person's statement for the month: the transactions they hold a share of, each with their
// part of the amount, and their total (from the backend, never added up here).
const route = useRoute()
const router = useRouter()
const store = useAssignmentsStore()
const id = computed(() => String(route.params.id))
const memberId = computed(() => String(route.params.memberId))

const person = computed(() => store.summary?.people.find((p) => p.memberId === memberId.value))
const lines = computed(() =>
  store.rows
    .filter((r) => r.status === 'assigned')
    .flatMap((r) => {
      const mine = r.shares.find((s) => s.memberId === memberId.value)
      return mine ? [{ row: r, mine, shared: r.shares.length > 1 }] : []
    }),
)
const categoryName = (categoryId: string | null) =>
  categoryId ? (store.categories.find((c) => c.id === categoryId)?.name ?? null) : null

const loading = computed(() => store.summaryStatus === 'loading' || store.status === 'loading')
const failed = computed(() => store.summaryError ?? store.error)

async function load() {
  await store.loadSummary(id.value)
  if (store.summary) {
    await store.load(
      id.value,
      store.summary.people.map((p) => p.memberId),
    )
  }
}
onMounted(() => void load())
</script>

<template>
  <AppLayout>
    <template #bar>
      <BackBar
        label="Back to the summary"
        @back="router.push({ name: 'statement-summary', params: { id } })"
      />
    </template>

    <LoadingRegion v-if="loading && !person" label="Loading the statement">
      <SkeletonRows :rows="5" bordered />
    </LoadingRegion>

    <div
      v-else-if="failed"
      class="rounded-lg border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ failed }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="load()">Try again</Button>
    </div>

    <p v-else-if="!person" class="rounded-lg border glass p-4 text-sm" role="alert">
      That person is not on this statement.
    </p>

    <template v-else-if="store.summary">
      <div class="mb-4">
        <h1 class="text-2xl font-semibold tracking-tight">{{ person.name }}</h1>
        <p class="text-sm text-muted-foreground" data-testid="month">
          {{ formatMonth(store.summary.month) }} · {{ formatDate(store.summary.periodStart) }} to
          {{ formatDate(store.summary.periodEnd) }}
        </p>
      </div>
      <p class="mb-4 flex items-baseline justify-between rounded-lg border glass p-4">
        <span class="text-sm font-medium">Total for the month</span>
        <span class="font-mono text-xl font-semibold tabular-nums" data-testid="total">{{
          formatCents(person.totalCents)
        }}</span>
      </p>
      <p v-if="!store.summary.complete" class="mb-4 text-sm text-muted-foreground" role="status">
        Some transactions are not assigned yet, so this total is not final.
      </p>

      <p v-if="!lines.length" class="rounded-lg border glass p-4 text-sm">
        {{ person.name }} holds no transactions on this statement.
      </p>
      <ul v-else class="divide-y rounded-lg border glass" aria-label="Transactions">
        <li v-for="l in lines" :key="l.row.id" class="flex items-start gap-3 px-4 py-3">
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium">{{ l.row.description }}</span>
            <span class="block text-xs text-muted-foreground">
              {{ formatDate(l.row.date) }}
              <template v-if="l.row.cardLast4">
                · <span class="font-mono">••{{ l.row.cardLast4 }}</span>
              </template>
              <template v-if="categoryName(l.row.categoryId)">
                · {{ categoryName(l.row.categoryId) }}
              </template>
              <template v-if="l.shared">
                · shared, of {{ formatCents(l.row.amountCents) }}
              </template>
            </span>
          </span>
          <span class="font-mono text-sm tabular-nums">{{
            l.mine.amountCents === null ? '—' : formatCents(l.mine.amountCents)
          }}</span>
        </li>
      </ul>
    </template>
  </AppLayout>
</template>
