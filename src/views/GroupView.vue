<script setup lang="ts">
import {
  PhArchive,
  PhArrowCounterClockwise,
  PhCheck,
  PhPencilSimple,
  PhX,
} from '@phosphor-icons/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import SkeletonLines from '@/components/common/SkeletonLines.vue'
import SkeletonRows from '@/components/common/SkeletonRows.vue'
import BackBar from '@/components/layout/BackBar.vue'
import AddMemberForm from '@/components/groups/AddMemberForm.vue'
import CardList from '@/components/groups/CardList.vue'
import MemberList from '@/components/groups/MemberList.vue'
import StatementList from '@/components/statements/StatementList.vue'
import UploadHistory from '@/components/statements/UploadHistory.vue'
import { Button } from '@/components/ui/button'
import { useAutoRetry } from '@/composables/useAutoRetry'
import AppLayout from '@/layouts/AppLayout.vue'
import { useGroupsStore } from '@/stores/groups'
import { useMeStore } from '@/stores/me'
import { useStatementsStore } from '@/stores/statements'
import { timeZoneOptions } from '@/utils/timeZones'

const groupsStore = useGroupsStore()
const meStore = useMeStore()
const statementsStore = useStatementsStore()
const route = useRoute()
const router = useRouter()

const groupId = computed(() => String(route.params.id))
const group = computed(() => groupsStore.current)

const editing = ref(false)
// What is typed while the group is edited in place; it replaces the title and time zone.
const nameDraft = ref('')
const zoneDraft = ref('')
const zones = computed(() => timeZoneOptions(zoneDraft.value || group.value?.timeZone || 'UTC'))

function startEditing() {
  nameDraft.value = group.value?.name ?? ''
  zoneDraft.value = group.value?.timeZone ?? ''
  groupError.value = null
  editing.value = true
}

function stopEditing() {
  editing.value = false
  groupError.value = null
}
const confirmingArchive = ref(false)
const busy = ref(false)
const busyMemberId = ref<string | null>(null)
const groupError = ref<string | null>(null)
const memberError = ref<string | null>(null)
const addMemberForm = ref<InstanceType<typeof AddMemberForm> | null>(null)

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
  void statementsStore.loadStatements(id)
  void statementsStore.loadAttempts(id)
  void groupsStore.loadCards(id)
}

watch(groupId, (id) => {
  editing.value = false
  confirmingArchive.value = false
  groupError.value = memberError.value = null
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

function saveGroup(value: { name: string; timeZone: string }) {
  groupError.value = null
  return run(
    async () => {
      await groupsStore.updateGroup(groupId.value, value)
      editing.value = false
    },
    (m) => (groupError.value = m),
  )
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

function addMember(name: string) {
  memberError.value = null
  return run(
    async () => {
      await groupsStore.addMember(groupId.value, name)
      addMemberForm.value?.reset()
    },
    (m) => (memberError.value = m),
  )
}

async function memberAction(memberId: string, action: () => Promise<void>) {
  memberError.value = null
  busyMemberId.value = memberId
  try {
    await action()
  } catch (err) {
    memberError.value = messageOf(err)
  } finally {
    busyMemberId.value = null
  }
}

const rename = (id: string, name: string) =>
  memberAction(id, () => groupsStore.renameMember(groupId.value, id, name))
const setActive = (id: string, isActive: boolean) =>
  memberAction(id, () => groupsStore.setMemberActive(groupId.value, id, isActive))
const remove = (id: string) => memberAction(id, () => groupsStore.deleteMember(groupId.value, id))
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
        <template v-else-if="editing">
          <Button
            class="h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs"
            variant="ghost"
            @click="stopEditing"
          >
            <PhX class="size-5" aria-hidden="true" />
            Cancel
          </Button>
          <Button
            type="submit"
            form="group-edit"
            class="h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs text-primary"
            variant="ghost"
            :disabled="busy || !nameDraft.trim()"
          >
            <PhCheck class="size-5" aria-hidden="true" />
            Save changes
          </Button>
        </template>
        <template v-else>
          <Button
            class="h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs"
            variant="ghost"
            @click="startEditing"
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
      <!-- Edited in place: the title and time zone become fields where they are; Save and Cancel
           are in the bar below. -->
      <form
        v-if="editing"
        id="group-edit"
        class="mb-6 animate-rise-in space-y-2"
        @submit.prevent="saveGroup({ name: nameDraft.trim(), timeZone: zoneDraft })"
      >
        <label class="sr-only" for="group-name">Group name</label>
        <input
          id="group-name"
          v-model="nameDraft"
          class="field w-full text-2xl font-semibold tracking-tight"
          maxlength="80"
          required
          autocomplete="off"
          placeholder="e.g. Flat 12"
        />
        <div class="flex items-center gap-2 text-sm text-muted-foreground">
          <label class="shrink-0" for="group-time-zone">Time zone</label>
          <select id="group-time-zone" v-model="zoneDraft" class="field min-w-0 flex-1">
            <option v-for="zone in zones" :key="zone" :value="zone">{{ zone }}</option>
          </select>
        </div>
        <p v-if="groupError" class="text-sm text-destructive" role="alert">{{ groupError }}</p>
      </form>
      <div v-else class="mb-6 min-w-0">
        <h1 class="truncate text-2xl font-semibold tracking-tight">{{ group.name }}</h1>
        <p class="text-sm text-muted-foreground">
          Time zone: {{ group.timeZone }}
          <span v-if="group.isArchived"> · Archived</span>
        </p>
      </div>

      <p v-if="groupError && !editing" class="mb-4 text-sm text-destructive" role="alert">
        {{ groupError }}
      </p>

      <h2 class="mb-3 font-semibold">Members</h2>
      <MemberList
        :members="group.members"
        :readonly="group.isArchived || !editing"
        :busy-id="busyMemberId"
        @rename="rename"
        @set-active="setActive"
        @remove="remove"
      />
      <div v-if="editing" class="mt-3 animate-rise-in rounded-lg border p-3">
        <AddMemberForm ref="addMemberForm" :busy="busy" @add="addMember" />
      </div>
      <p v-if="memberError" class="mt-3 text-sm text-destructive" role="alert">
        {{ memberError }}
      </p>

      <section class="mt-10" aria-labelledby="statements-heading">
        <div class="mb-3 flex items-center justify-between gap-3">
          <h2 id="statements-heading" class="font-semibold">Statements</h2>
        </div>
        <p
          v-if="statementsStore.statementsStatus === 'error'"
          class="text-sm text-destructive"
          role="alert"
        >
          {{ statementsStore.statementsError }}
          <Button variant="link" size="sm" @click="statementsStore.loadStatements(groupId)">
            Try again
          </Button>
        </p>
        <LoadingRegion
          v-else-if="statementsStore.statementsStatus !== 'ready'"
          label="Loading statements…"
        >
          <SkeletonRows :rows="2" bordered />
        </LoadingRegion>
        <p v-else-if="!statementsStore.statements.length" class="text-sm text-muted-foreground">
          No statements yet.
        </p>
        <StatementList
          v-else
          :statements="statementsStore.statements"
          @open="(id) => router.push({ name: 'statement', params: { id } })"
        />
        <details v-if="statementsStore.attempts.length" class="mt-4">
          <summary class="cursor-pointer text-sm text-muted-foreground">Upload history</summary>
          <UploadHistory class="mt-2" :attempts="statementsStore.attempts" />
        </details>
      </section>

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
