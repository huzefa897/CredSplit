<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { PhX } from '@phosphor-icons/vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonRows from '@/shared/components/common/SkeletonRows.vue'
import StatementEntryList from '@/features/statements/components/StatementEntryList.vue'
import { Button } from '@/shared/ui/button'
import { useAutoRetry } from '@/shared/composables/useAutoRetry'
import AppLayout from '@/shared/layouts/AppLayout.vue'
import { useOverviewStore } from '@/features/home'

const overview = useOverviewStore()
const router = useRouter()
const route = useRoute()

// ?group=<id> narrows the page to one group (the group page links here), with a chip to clear it.
const groupFilter = computed(() =>
  typeof route.query.group === 'string' ? route.query.group : null,
)
const scoped = computed(() =>
  groupFilter.value
    ? overview.entries.filter((e) => e.statement.groupId === groupFilter.value)
    : overview.entries,
)
const groupFilterName = computed(
  () => overview.groups.find((g) => g.id === groupFilter.value)?.name ?? 'this group',
)
const clearFilter = () => void router.replace({ name: 'statements' })

// A draft is a statement that has not been split yet: still in review or verified. Once people
// start assigning its transactions (and when it is final) it is a statement.
const isDraft = (e: { statement: { status: string } }) =>
  e.statement.status === 'in_review' || e.statement.status === 'verified'
const drafts = computed(() => scoped.value.filter(isDraft))
const split = computed(() => scoped.value.filter((e) => !isDraft(e)))

// The tab the person picked; until then, the statements, or the drafts if there is no split one.
const picked = ref<'statements' | 'drafts' | null>(null)
const tab = computed(() => picked.value ?? (split.value.length ? 'statements' : 'drafts'))

// Drafts waiting for a person come first; the rest follow in the same order.
const attention = computed(() => scoped.value.filter((e) => e.statement.status === 'in_review'))
const others = computed(() => drafts.value.filter((e) => e.statement.status !== 'in_review'))

useAutoRetry(
  () => overview.status,
  () => void overview.load(),
  () => overview.retryable,
)

onMounted(() => void overview.load())

const open = (id: string) => void router.push({ name: 'statement', params: { id } })
const openPeople = (id: string) => void router.push({ name: 'statement-summary', params: { id } })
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
      <p v-if="groupFilter" class="mb-4" data-testid="group-filter">
        <span
          class="inline-flex min-h-9 items-center gap-1 rounded-full border bg-primary-subtle py-1 pr-1 pl-3 text-sm font-medium"
        >
          {{ groupFilterName }}
          <button
            type="button"
            class="flex size-8 items-center justify-center rounded-full hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            aria-label="Show all statements"
            @click="clearFilter"
          >
            <PhX class="size-4" aria-hidden="true" />
          </button>
        </span>
      </p>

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
        <StatementEntryList
          v-if="split.length"
          :entries="split"
          @open="open"
          @people="openPeople"
        />
        <p v-else class="rounded-lg border glass p-4 text-sm">
          Nothing has been split yet. Finish a draft and it will show here.
        </p>
      </template>

      <template v-else>
        <p v-if="!drafts.length" class="rounded-lg border glass p-4 text-sm">
          No drafts. Every statement has been split.
        </p>
        <section v-if="attention.length" aria-label="Needs attention" class="mb-8 animate-rise-in">
          <h2 class="mb-2 text-sm font-semibold">Needs attention</h2>
          <StatementEntryList :entries="attention" @open="open" />
        </section>

        <section v-if="others.length" aria-label="Drafts" class="animate-rise-in">
          <h2 v-if="attention.length" class="mb-2 text-sm font-semibold">Others</h2>
          <StatementEntryList :entries="others" @open="open" />
        </section>
      </template>
    </template>
  </AppLayout>
</template>
