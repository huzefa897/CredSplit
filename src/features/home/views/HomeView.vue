<script setup lang="ts">
import { PhCheckCircle } from '@phosphor-icons/vue'
import { onMounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { GroupList } from '@/features/groups'
import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonRows from '@/shared/components/common/SkeletonRows.vue'
import { StatementEntryList } from '@/features/statements'
import { Button } from '@/shared/ui/button'
import { useAutoRetry } from '@/shared/composables/useAutoRetry'
import AppLayout from '@/shared/layouts/AppLayout.vue'
import { useMeStore } from '@/features/auth'
import { useOverviewStore } from '@/features/home/stores/overview'

// A read-only overview: the groups at a glance and the statements waiting for a person. Changes
// happen on each group's and statement's own screen.
const overview = useOverviewStore()
const meStore = useMeStore()
const router = useRouter()

// How many groups Home shows before sending people to the full list.
const GLANCE = 3

useAutoRetry(
  () => overview.status,
  () => void overview.load(),
  () => overview.retryable,
)

onMounted(() => {
  // The backend accepting (or refusing) the account is checked here, as the first screen.
  void meStore.load()
  void overview.load()
})
</script>

<template>
  <AppLayout>
    <h1 class="mb-6 text-2xl font-semibold tracking-tight">Home</h1>

    <div
      v-if="overview.status === 'error'"
      class="rounded-lg border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ overview.error }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="overview.load()">Try again</Button>
    </div>

    <LoadingRegion v-else-if="overview.status !== 'ready'" label="Loading your overview…">
      <SkeletonRows :rows="4" bordered />
    </LoadingRegion>

    <div v-else class="animate-rise-in space-y-8">
      <section aria-label="Needs attention">
        <h2 class="mb-2 text-sm font-semibold">Needs attention</h2>
        <StatementEntryList
          v-if="overview.needsAttention.length"
          :entries="overview.needsAttention"
          @open="(id) => router.push({ name: 'statement', params: { id } })"
        />
        <p
          v-else
          class="flex items-center gap-2 rounded-lg border glass p-4 text-sm text-muted-foreground"
        >
          <PhCheckCircle class="size-5 shrink-0 text-success" weight="bold" aria-hidden="true" />
          Nothing needs your attention.
        </p>
      </section>

      <section v-if="overview.toAssign.length" aria-label="Ready to assign">
        <h2 class="mb-2 text-sm font-semibold">Ready to assign</h2>
        <StatementEntryList
          :entries="overview.toAssign"
          @open="(id) => router.push({ name: 'assign', params: { id } })"
        />
      </section>

      <section aria-label="Your groups">
        <div class="mb-2 flex items-center justify-between gap-4">
          <h2 class="text-sm font-semibold">Your groups</h2>
          <RouterLink
            to="/groups"
            class="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            All groups
          </RouterLink>
        </div>
        <GroupList
          v-if="overview.groups.length"
          :groups="overview.groups.slice(0, GLANCE)"
          @open="(id) => router.push({ name: 'group', params: { id } })"
        />
        <p v-else class="rounded-lg border glass p-4 text-sm">
          You have no groups yet.
          <RouterLink to="/groups" class="font-medium text-primary underline underline-offset-4">
            Create one
          </RouterLink>
          for the people who share a credit card.
        </p>
      </section>
    </div>
  </AppLayout>
</template>
