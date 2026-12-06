<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import LoadingRegion from '@/components/common/LoadingRegion.vue'
import SkeletonRows from '@/components/common/SkeletonRows.vue'
import GroupForm from '@/components/groups/GroupForm.vue'
import GroupList from '@/components/groups/GroupList.vue'
import { Button } from '@/components/ui/button'
import { useAutoRetry } from '@/composables/useAutoRetry'
import { useLogout } from '@/composables/useLogout'
import AppLayout from '@/layouts/AppLayout.vue'
import { useGroupsStore } from '@/stores/groups'
import { useMeStore } from '@/stores/me'

const groupsStore = useGroupsStore()
const meStore = useMeStore()
const router = useRouter()
const logout = useLogout()

const personLabel = computed(() => meStore.me?.name || meStore.me?.email || '')
const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

const creating = ref(false)
const busy = ref(false)
const createError = ref<string | null>(null)
const showArchived = ref(false)

useAutoRetry(
  () => groupsStore.groupsStatus,
  () => void groupsStore.loadGroups(),
)

onMounted(() => {
  void meStore.load()
  void groupsStore.loadGroups()
})

async function create(value: { name: string; timeZone: string }) {
  busy.value = true
  createError.value = null
  try {
    const group = await groupsStore.createGroup(value)
    await router.push({ name: 'group', params: { id: group.id } })
  } catch (err) {
    createError.value = err instanceof Error ? err.message : 'Something went wrong.'
  } finally {
    busy.value = false
  }
}

function toggleArchived() {
  showArchived.value = !showArchived.value
  if (showArchived.value) void groupsStore.loadArchived()
}

function open(id: string) {
  void router.push({ name: 'group', params: { id } })
}
</script>

<template>
  <AppLayout :person-label="personLabel" @logout="logout">
    <div class="mb-6 flex items-center justify-between gap-4">
      <h1 class="text-2xl font-bold tracking-tight">Groups</h1>
      <Button v-if="!creating" @click="creating = true">New group</Button>
    </div>

    <section v-if="creating" class="mb-6 animate-rise-in rounded-xl border p-4 sm:p-6">
      <h2 class="mb-4 font-semibold">New group</h2>
      <GroupForm
        submit-label="Create group"
        :initial-time-zone="browserTimeZone"
        :busy="busy"
        :error="createError"
        @submit="create"
        @cancel="((creating = false), (createError = null))"
      />
    </section>

    <div
      v-if="groupsStore.groupsStatus === 'error'"
      class="rounded-xl border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ groupsStore.groupsError }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="groupsStore.loadGroups()">
        Try again
      </Button>
    </div>

    <LoadingRegion v-else-if="groupsStore.groupsStatus !== 'ready'" label="Loading your groups…">
      <SkeletonRows :rows="3" bordered />
    </LoadingRegion>

    <GroupList v-else-if="groupsStore.groups.length" :groups="groupsStore.groups" @open="open" />

    <p v-else class="rounded-xl border p-6 text-sm text-muted-foreground">
      You have no groups yet. Create one for the people who share a credit card.
    </p>

    <section class="mt-8">
      <Button variant="ghost" size="sm" :aria-expanded="showArchived" @click="toggleArchived">
        {{ showArchived ? 'Hide archived groups' : 'Show archived groups' }}
      </Button>

      <div v-if="showArchived" class="mt-3">
        <div
          v-if="groupsStore.archivedStatus === 'error'"
          class="rounded-xl border border-destructive/30 bg-destructive/5 p-4"
          role="alert"
        >
          <p class="text-sm text-destructive">{{ groupsStore.archivedError }}</p>
          <Button class="mt-3" variant="outline" size="sm" @click="groupsStore.loadArchived()">
            Try again
          </Button>
        </div>
        <LoadingRegion
          v-else-if="groupsStore.archivedStatus !== 'ready'"
          label="Loading archived groups…"
        >
          <SkeletonRows :rows="2" bordered />
        </LoadingRegion>
        <GroupList
          v-else-if="groupsStore.archived.length"
          :groups="groupsStore.archived"
          @open="open"
        />
        <p v-else class="text-sm text-muted-foreground">No archived groups.</p>
      </div>
    </section>
  </AppLayout>
</template>
