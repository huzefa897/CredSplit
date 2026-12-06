<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import LoadingRegion from '@/components/common/LoadingRegion.vue'
import SkeletonLines from '@/components/common/SkeletonLines.vue'
import SkeletonRows from '@/components/common/SkeletonRows.vue'
import AddMemberForm from '@/components/groups/AddMemberForm.vue'
import ArchiveConfirm from '@/components/groups/ArchiveConfirm.vue'
import GroupForm from '@/components/groups/GroupForm.vue'
import CardList from '@/components/groups/CardList.vue'
import MemberList from '@/components/groups/MemberList.vue'
import StatementList from '@/components/statements/StatementList.vue'
import UploadHistory from '@/components/statements/UploadHistory.vue'
import { Button } from '@/components/ui/button'
import { useAutoRetry } from '@/composables/useAutoRetry'
import { useLogout } from '@/composables/useLogout'
import AppLayout from '@/layouts/AppLayout.vue'
import { useGroupsStore } from '@/stores/groups'
import { useMeStore } from '@/stores/me'
import { useStatementsStore } from '@/stores/statements'

const groupsStore = useGroupsStore()
const meStore = useMeStore()
const statementsStore = useStatementsStore()
const route = useRoute()
const router = useRouter()
const logout = useLogout()

const personLabel = computed(() => meStore.me?.name || meStore.me?.email || '')
const groupId = computed(() => String(route.params.id))
const group = computed(() => groupsStore.current)

const editing = ref(false)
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
  <AppLayout :person-label="personLabel" @logout="logout">
    <Button class="mb-4" variant="ghost" size="sm" @click="router.push({ name: 'groups' })">
      All groups
    </Button>

    <div
      v-if="groupsStore.currentStatus === 'error'"
      class="rounded-xl border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ groupsStore.currentError }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="groupsStore.loadGroup(groupId)">
        Try again
      </Button>
    </div>

    <template v-else-if="group && group.id === groupId">
      <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <h1 class="truncate text-2xl font-bold tracking-tight">{{ group.name }}</h1>
          <p class="text-sm text-muted-foreground">
            Time zone: {{ group.timeZone }}
            <span v-if="group.isArchived"> · Archived</span>
          </p>
        </div>
        <div class="flex gap-2">
          <Button v-if="group.isArchived" :disabled="busy" @click="restore">Restore group</Button>
          <template v-else>
            <Button variant="outline" @click="editing = !editing">Edit group</Button>
            <Button variant="outline" @click="confirmingArchive = true">Archive</Button>
          </template>
        </div>
      </div>

      <p v-if="groupError && !editing" class="mb-4 text-sm text-destructive" role="alert">
        {{ groupError }}
      </p>

      <section v-if="editing" class="mb-6 animate-rise-in rounded-xl border p-4 sm:p-6">
        <GroupForm
          submit-label="Save changes"
          :initial-name="group.name"
          :initial-time-zone="group.timeZone"
          :busy="busy"
          :error="groupError"
          @submit="saveGroup"
          @cancel="((editing = false), (groupError = null))"
        />
      </section>

      <ArchiveConfirm
        v-if="confirmingArchive"
        class="mb-6"
        :group-name="group.name"
        :busy="busy"
        @confirm="archive"
        @cancel="confirmingArchive = false"
      />

      <h2 class="mb-3 font-semibold">Members</h2>
      <MemberList
        :members="group.members"
        :readonly="group.isArchived"
        :busy-id="busyMemberId"
        @rename="rename"
        @set-active="setActive"
        @remove="remove"
      />
      <p v-if="memberError" class="mt-3 text-sm text-destructive" role="alert">
        {{ memberError }}
      </p>

      <div v-if="!group.isArchived" class="mt-6">
        <AddMemberForm ref="addMemberForm" :busy="busy" @add="addMember" />
      </div>

      <section class="mt-10" aria-labelledby="statements-heading">
        <div class="mb-3 flex items-center justify-between gap-3">
          <h2 id="statements-heading" class="font-semibold">Statements</h2>
          <Button
            v-if="!group.isArchived"
            size="sm"
            @click="router.push({ name: 'statement-upload', params: { id: groupId } })"
          >
            Upload a statement
          </Button>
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
  </AppLayout>
</template>
