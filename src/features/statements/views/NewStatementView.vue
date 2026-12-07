<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import BackBar from '@/shared/components/layout/BackBar.vue'
import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonRows from '@/shared/components/common/SkeletonRows.vue'
import GroupMemberPicker from '@/features/statements/components/GroupMemberPicker.vue'
import JourneySteps from '@/features/statements/components/JourneySteps.vue'
import { Button } from '@/shared/ui/button'
import { useAutoRetry } from '@/shared/composables/useAutoRetry'
import AppLayout from '@/shared/layouts/AppLayout.vue'
import { useCreateStatementStore } from '@/features/statements/stores/createStatement'
import { bankById } from '@/shared/utils/banks'
import { createFilesRoute, goBack } from '@/features/statements/utils/createFlow'

// Step 2 of the new-statement journey (bank, group, files, members): which group is it for?
const createStore = useCreateStatementStore()
const route = useRoute()
const router = useRouter()

const bank = computed(() => bankById(route.query.bank))

useAutoRetry(
  () => createStore.status,
  () => void createStore.loadGroups(),
)

onMounted(() => {
  // Only banks that can be read have a journey; anything else starts again from the menu.
  if (!bank.value) {
    void router.replace({ name: 'home' })
    return
  }
  void createStore.loadGroups()
})

// Back follows the history to where the journey started; with none (a direct link) it goes home.
function back() {
  goBack(router, { name: 'home' })
}

function proceed() {
  const id = createStore.confirmPeople()
  if (id) void router.push(createFilesRoute(id, bank.value?.id))
}
</script>

<template>
  <AppLayout>
    <template #bar>
      <BackBar label="Back" @back="back" />
    </template>
    <JourneySteps current="group" :bank="bank?.name" />
    <h1 class="mb-1 text-2xl font-semibold tracking-tight">Which group is this for?</h1>
    <p class="mb-6 text-sm text-muted-foreground">
      Pick the group, then tick who shares the statement. It is read into that group.
    </p>

    <div
      v-if="createStore.status === 'error'"
      class="rounded-lg border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ createStore.error }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="createStore.loadGroups()">
        Try again
      </Button>
    </div>

    <LoadingRegion v-else-if="createStore.status !== 'ready'" label="Loading your groups…">
      <SkeletonRows :rows="3" bordered />
    </LoadingRegion>

    <GroupMemberPicker
      v-else-if="createStore.groups.length"
      :groups="createStore.groups"
      :open-id="createStore.openGroupId"
      :members="createStore.members"
      :members-error="createStore.membersError"
      :selected-ids="createStore.selectedIds"
      @open="createStore.openGroup"
      @toggle="createStore.toggleMember"
      @continue="proceed"
      @retry="createStore.reloadMembers"
    />

    <p v-else class="glass rounded-lg border p-4 text-sm">
      You have no groups yet.
      <RouterLink to="/groups" class="font-medium text-primary underline underline-offset-4">
        Create one
      </RouterLink>
      for the people who share a credit card, then come back.
    </p>
  </AppLayout>
</template>
