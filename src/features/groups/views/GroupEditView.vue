<script setup lang="ts">
import { PhCheck, PhPlus } from '@phosphor-icons/vue'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonLines from '@/shared/components/common/SkeletonLines.vue'
import SkeletonRows from '@/shared/components/common/SkeletonRows.vue'
import AddMemberForm from '@/features/groups/components/AddMemberForm.vue'
import MemberList from '@/features/groups/components/MemberList.vue'
import BackBar from '@/shared/components/layout/BackBar.vue'
import { Button } from '@/shared/ui/button'
import TimeZonePicker from '@/features/groups/components/TimeZonePicker.vue'
import { useAutoRetry } from '@/shared/composables/useAutoRetry'
import AppLayout from '@/shared/layouts/AppLayout.vue'
import { useGroupsStore } from '@/features/groups/stores/groups'
import { useMeStore } from '@/features/auth/stores/me'
import { timeZoneOptions } from '@/features/groups/utils/timeZones'

// The page for editing one group: its name, time zone and members, and nothing else (no
// statements or cards). Every change goes to the backend; the group's own page shows the result.
const groupsStore = useGroupsStore()
const meStore = useMeStore()
const route = useRoute()
const router = useRouter()

const groupId = computed(() => String(route.params.id))
const group = computed(() =>
  groupsStore.current?.id === groupId.value ? groupsStore.current : null,
)

const nameDraft = ref('')
const zoneDraft = ref('')
const zones = computed(() => timeZoneOptions(zoneDraft.value || group.value?.timeZone || 'UTC'))

const busy = ref(false)
const busyMemberId = ref<string | null>(null)
const groupError = ref<string | null>(null)
const memberError = ref<string | null>(null)
const addMemberForm = ref<InstanceType<typeof AddMemberForm> | null>(null)
// The add-member field opens from the Add button in the Members row.
const adding = ref(false)

async function toggleAdding() {
  adding.value = !adding.value
  if (adding.value) {
    await nextTick()
    document.getElementById('new-member-name')?.focus()
  }
}

useAutoRetry(
  () => groupsStore.currentStatus,
  () => void groupsStore.loadGroup(groupId.value),
)

onMounted(() => {
  void meStore.load()
  void groupsStore.loadGroup(groupId.value)
})

// The fields start from the group once it has loaded; an archived group can't be edited.
watch(
  group,
  (g, previous) => {
    if (!g) return
    if (g.isArchived) {
      void router.replace({ name: 'group', params: { id: g.id } })
      return
    }
    if (!previous || previous.id !== g.id) {
      nameDraft.value = g.name
      zoneDraft.value = g.timeZone
    }
  },
  { immediate: true },
)

const messageOf = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong.')

async function save() {
  groupError.value = null
  busy.value = true
  try {
    await groupsStore.updateGroup(groupId.value, {
      name: nameDraft.value.trim(),
      timeZone: zoneDraft.value,
    })
    await router.push({ name: 'group', params: { id: groupId.value } })
  } catch (err) {
    groupError.value = messageOf(err)
  } finally {
    busy.value = false
  }
}

async function addMember(name: string) {
  memberError.value = null
  busy.value = true
  try {
    await groupsStore.addMember(groupId.value, name)
    addMemberForm.value?.reset()
    adding.value = false
  } catch (err) {
    memberError.value = messageOf(err)
  } finally {
    busy.value = false
  }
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

const back = () => router.push({ name: 'group', params: { id: groupId.value } })
</script>

<template>
  <AppLayout>
    <template v-if="group" #bar>
      <BackBar label="Back to the group" @back="back">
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
      </BackBar>
    </template>

    <div
      v-if="groupsStore.currentStatus === 'error' && !group"
      class="rounded-lg border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ groupsStore.currentError }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="groupsStore.loadGroup(groupId)">
        Try again
      </Button>
    </div>

    <template v-else-if="group">
      <h1 class="mb-6 text-2xl font-semibold tracking-tight">Edit group</h1>

      <form id="group-edit" class="mb-8 space-y-4" @submit.prevent="save">
        <div class="space-y-1.5">
          <label class="text-sm font-medium" for="group-name">Group name</label>
          <input
            id="group-name"
            v-model="nameDraft"
            class="field w-full"
            maxlength="80"
            required
            autocomplete="off"
            placeholder="e.g. Flat 12"
          />
        </div>
        <div class="space-y-1.5">
          <label class="text-sm font-medium" for="group-time-zone">Time zone</label>
          <TimeZonePicker id="group-time-zone" v-model="zoneDraft" :zones="zones" />
        </div>
        <p v-if="groupError" class="text-sm text-destructive" role="alert">{{ groupError }}</p>
      </form>

      <div class="mb-3 flex items-center justify-between gap-3">
        <h2 class="font-semibold">Members</h2>
        <Button size="sm" variant="outline" :aria-expanded="adding" @click="toggleAdding">
          <PhPlus class="size-4" aria-hidden="true" />
          Add
        </Button>
      </div>
      <MemberList
        :members="group.members"
        :busy-id="busyMemberId"
        @rename="rename"
        @set-active="setActive"
        @remove="remove"
      />
      <div v-if="adding" class="mt-3 animate-rise-in rounded-lg border p-3">
        <AddMemberForm ref="addMemberForm" :busy="busy" @add="addMember" @cancel="adding = false" />
      </div>
      <p v-if="memberError" class="mt-3 text-sm text-destructive" role="alert">
        {{ memberError }}
      </p>
    </template>

    <LoadingRegion v-else label="Loading the group…">
      <SkeletonLines :lines="1" heading />
      <div class="mt-6">
        <SkeletonRows :rows="3" bordered />
      </div>
    </LoadingRegion>
  </AppLayout>
</template>
