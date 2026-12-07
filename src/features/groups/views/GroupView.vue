<script setup lang="ts">
import { PhArchive, PhArrowCounterClockwise, PhPencilSimple } from '@phosphor-icons/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import ConfirmDialog from '@/shared/components/common/ConfirmDialog.vue'
import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonLines from '@/shared/components/common/SkeletonLines.vue'
import SkeletonRows from '@/shared/components/common/SkeletonRows.vue'
import BackBar from '@/shared/components/layout/BackBar.vue'
import CardList from '@/features/groups/components/CardList.vue'
import MemberList from '@/features/groups/components/MemberList.vue'
import { Button } from '@/shared/ui/button'
import { useAutoRetry } from '@/shared/composables/useAutoRetry'
import AppLayout from '@/shared/layouts/AppLayout.vue'
import { useGroupsStore } from '@/features/groups/stores/groups'
import { useMeStore } from '@/features/auth/stores/me'

const groupsStore = useGroupsStore()
const meStore = useMeStore()
const route = useRoute()
const router = useRouter()

const groupId = computed(() => String(route.params.id))
const group = computed(() => groupsStore.current)

const confirmingArchive = ref(false)
const busy = ref(false)
const groupError = ref<string | null>(null)

useAutoRetry(
  () => groupsStore.currentStatus,
  () => void groupsStore.loadGroup(groupId.value),
)

onMounted(() => {
  void meStore.load()
  void groupsStore.loadGroup(groupId.value)
  loadStatementParts(groupId.value)
})

function loadStatementParts(id: string) {
  void groupsStore.loadCards(id)
}

watch(groupId, (id) => {
  confirmingArchive.value = false
  groupError.value = null
  void groupsStore.loadGroup(id)
  loadStatementParts(id)
})

function messageOf(err: unknown) {
  return err instanceof Error ? err.message : 'Something went wrong.'
}

async function run(action: () => Promise<void>, onError: (message: string) => void) {
  busy.value = true
  try {
    await action()
  } catch (err) {
    onError(messageOf(err))
  } finally {
    busy.value = false
  }
}

function archive() {
  groupError.value = null
  return run(
    async () => {
      await groupsStore.archiveGroup(groupId.value)
      confirmingArchive.value = false
    },
    (m) => {
      groupError.value = m
      confirmingArchive.value = false
    },
  )
}

function restore() {
  groupError.value = null
  return run(
    () => groupsStore.restoreGroup(groupId.value),
    (m) => (groupError.value = m),
  )
}
</script>

<template>
  <AppLayout>
    <!-- The actions sit where the nav is, after the curved Back arrow. -->
    <template v-if="group && group.id === groupId" #bar>
      <BackBar label="Back to your groups" @back="router.push({ name: 'groups' })">
        <Button
          v-if="group.isArchived"
          class="h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs"
          variant="ghost"
          :disabled="busy"
          @click="restore"
        >
          <PhArrowCounterClockwise class="size-5" aria-hidden="true" />
          Restore group
        </Button>
        <template v-else>
          <Button
            class="h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs"
            variant="ghost"
            @click="router.push({ name: 'group-edit', params: { id: groupId } })"
          >
            <PhPencilSimple class="size-5" aria-hidden="true" />
            Edit group
          </Button>
          <Button
            class="h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs text-destructive hover:text-destructive"
            variant="ghost"
            @click="confirmingArchive = true"
          >
            <PhArchive class="size-5" aria-hidden="true" />
            Archive
          </Button>
        </template>
      </BackBar>
    </template>

    <div
      v-if="groupsStore.currentStatus === 'error'"
      class="rounded-lg border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ groupsStore.currentError }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="groupsStore.loadGroup(groupId)">
        Try again
      </Button>
    </div>

    <template v-else-if="group && group.id === groupId">
      <div class="mb-6 min-w-0">
        <h1 class="truncate text-2xl font-semibold tracking-tight">{{ group.name }}</h1>
        <p class="text-sm text-muted-foreground">
          Time zone: {{ group.timeZone }}
          <span v-if="group.isArchived"> · Archived</span>
        </p>
      </div>

      <p v-if="groupError" class="mb-4 text-sm text-destructive" role="alert">
        {{ groupError }}
      </p>

      <h2 class="mb-3 font-semibold">Members</h2>
      <MemberList :members="group.members" readonly />

      <!-- A group's statements grow without end, so they are not listed here. -->
      <p class="mt-10 text-sm text-muted-foreground">
        Want to see the statements for this group?
        <RouterLink
          :to="{ name: 'statements', query: { group: group.id } }"
          class="font-medium text-primary underline underline-offset-4"
        >
          Click here
        </RouterLink>
      </p>

      <section class="mt-10" aria-labelledby="cards-heading">
        <h2 id="cards-heading" class="mb-3 font-semibold">
          Cards<span v-if="group.accountLast4" class="font-normal text-muted-foreground">
            · account ••{{ group.accountLast4 }}</span
          >
        </h2>
        <p v-if="groupsStore.cardsStatus === 'error'" class="text-sm text-destructive" role="alert">
          {{ groupsStore.cardsError }}
          <Button variant="link" size="sm" @click="groupsStore.loadCards(groupId)"
            >Try again</Button
          >
        </p>
        <LoadingRegion v-else-if="groupsStore.cardsStatus !== 'ready'" label="Loading cards…">
          <SkeletonRows :rows="2" bordered />
        </LoadingRegion>
        <p v-else-if="!groupsStore.cards.length" class="text-sm text-muted-foreground">
          Cards appear once a statement is verified.
        </p>
        <CardList v-else :cards="groupsStore.cards" :members="group.members" />
      </section>
    </template>

    <LoadingRegion v-else label="Loading the group…">
      <SkeletonLines :lines="1" heading />
      <div class="mt-6">
        <SkeletonRows :rows="3" bordered />
      </div>
    </LoadingRegion>

    <ConfirmDialog
      v-if="group"
      v-model:open="confirmingArchive"
      :title="`Archive ${group.name}?`"
      description="It becomes read-only and leaves your active list. You can restore it later."
      confirm-label="Archive group"
      destructive
      :busy="busy"
      @confirm="archive"
    />
  </AppLayout>
</template>
