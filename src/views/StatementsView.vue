<script setup lang="ts">
import { computed, onMounted } from 'vue'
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

// Statements that wait for a person come first; everything else follows in the same order.
const others = computed(() => overview.entries.filter((e) => e.statement.status !== 'in_review'))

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

    <p v-else-if="!overview.entries.length" class="rounded-lg border bg-card p-4 text-sm">
      No statements yet. Open a
      <RouterLink to="/groups" class="font-medium text-primary underline underline-offset-4">
        group
      </RouterLink>
      to upload one.
    </p>

    <template v-else>
      <section
        v-if="overview.needsAttention.length"
        aria-label="Needs attention"
        class="mb-8 animate-rise-in"
      >
        <h2 class="mb-2 text-sm font-semibold">Needs attention</h2>
        <StatementEntryList :entries="overview.needsAttention" @open="open" />
      </section>

      <section v-if="others.length" aria-label="All statements" class="animate-rise-in">
        <h2 v-if="overview.needsAttention.length" class="mb-2 text-sm font-semibold">Others</h2>
        <StatementEntryList :entries="others" @open="open" />
      </section>
    </template>
  </AppLayout>
</template>
