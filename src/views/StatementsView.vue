<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import LoadingRegion from '@/components/common/LoadingRegion.vue'
import SkeletonRows from '@/components/common/SkeletonRows.vue'
import StatementEntryList from '@/components/statements/StatementEntryList.vue'
import { Button } from '@/components/ui/button'
import { useAutoRetry } from '@/composables/useAutoRetry'
import AppLayout from '@/layouts/AppLayout.vue'
import { useOverviewStore } from '@/stores/overview'

const overview = useOverviewStore()
const router = useRouter()

// A draft is a statement that has not been split yet: still in review or verified. Once people
// start assigning its transactions (and when it is final) it is a statement.
const isDraft = (e: { statement: { status: string } }) =>
  e.statement.status === 'in_review' || e.statement.status === 'verified'
const drafts = computed(() => overview.entries.filter(isDraft))
const split = computed(() => overview.entries.filter((e) => !isDraft(e)))

// The tab the person picked; until then, the statements, or the drafts if there is no split one.
const picked = ref<'statements' | 'drafts' | null>(null)
const tab = computed(() => picked.value ?? (split.value.length ? 'statements' : 'drafts'))

// Drafts waiting for a person come first; the rest follow in the same order.
const others = computed(() => drafts.value.filter((e) => e.statement.status !== 'in_review'))

useAutoRetry(
  () => overview.status,
  () => void overview.load(),
)

onMounted(() => void overview.load())

const open = (id: string) => void router.push({ name: 'statement', params: { id } })
</script>

<template>
  <AppLayout>
    <h1 class="mb-6 text-2xl font-semibold tracking-tight">Statements</h1>

    <div
      v-if="overview.status === 'error'"
      class="rounded-lg border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ overview.error }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="overview.load()">Try again</Button>
    </div>

    <LoadingRegion v-else-if="overview.status !== 'ready'" label="Loading your statements…">
      <SkeletonRows :rows="4" bordered />
    </LoadingRegion>

    <p v-else-if="!overview.entries.length" class="rounded-lg border glass p-4 text-sm">
      No statements yet. Open a
      <RouterLink to="/groups" class="font-medium text-primary underline underline-offset-4">
        group
      </RouterLink>
      to upload one.
    </p>

    <template v-else>
      <div class="mb-5 flex gap-1 rounded-xl border bg-muted p-1" role="group" aria-label="Show">
        <button
          v-for="t in [
            { id: 'statements', label: 'Statements', count: split.length },
            { id: 'drafts', label: 'Drafts', count: drafts.length },
          ] as const"
          :key="t.id"
          type="button"
          class="flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          :class="
            tab === t.id
              ? 'bg-card text-primary shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          "
          :aria-pressed="tab === t.id"
          @click="picked = t.id"
        >
          {{ t.label }}
          <span class="rounded-full bg-primary-subtle px-2 text-xs tabular-nums">{{
            t.count
          }}</span>
        </button>
      </div>

      <template v-if="tab === 'statements'">
        <StatementEntryList v-if="split.length" :entries="split" @open="open" />
        <p v-else class="rounded-lg border glass p-4 text-sm">
          Nothing has been split yet. Finish a draft and it will show here.
        </p>
      </template>

      <template v-else>
        <p v-if="!drafts.length" class="rounded-lg border glass p-4 text-sm">
          No drafts. Every statement has been split.
        </p>
        <section
          v-if="overview.needsAttention.length"
          aria-label="Needs attention"
          class="mb-8 animate-rise-in"
        >
          <h2 class="mb-2 text-sm font-semibold">Needs attention</h2>
          <StatementEntryList :entries="overview.needsAttention" @open="open" />
        </section>

        <section v-if="others.length" aria-label="Drafts" class="animate-rise-in">
          <h2 v-if="overview.needsAttention.length" class="mb-2 text-sm font-semibold">Others</h2>
          <StatementEntryList :entries="others" @open="open" />
        </section>
      </template>
    </template>
  </AppLayout>
</template>
