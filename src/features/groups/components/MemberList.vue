<script setup lang="ts">
import { PhPencilSimple, PhTrash, PhUserCheck, PhUserMinus } from '@phosphor-icons/vue'
import { nextTick, ref } from 'vue'

import ConfirmDialog from '@/shared/components/common/ConfirmDialog.vue'
import { Button } from '@/shared/ui/button'
import type { Member } from '@/features/groups/types/group'

defineProps<{
  members: Member[]
  // An archived group can't be changed.
  readonly?: boolean
  // The member a request is in flight for.
  busyId?: string | null
}>()

const emit = defineEmits<{
  rename: [id: string, name: string]
  setActive: [id: string, isActive: boolean]
  remove: [id: string]
}>()

// A change that is hard to undo waits for a yes.
const pending = ref<{ kind: 'deactivate' | 'delete'; member: Member } | null>(null)
const asking = ref(false)

function ask(kind: 'deactivate' | 'delete', member: Member) {
  pending.value = { kind, member }
  asking.value = true
}

function confirm() {
  const p = pending.value
  asking.value = false
  if (!p) return
  if (p.kind === 'deactivate') emit('setActive', p.member.id, false)
  else emit('remove', p.member.id)
}

const editingId = ref<string | null>(null)
const draft = ref('')

async function startEdit(member: Member) {
  editingId.value = member.id
  draft.value = member.name
  await nextTick()
  document.getElementById(`rename-${member.id}`)?.focus()
}

function saveEdit(member: Member) {
  const name = draft.value.trim()
  editingId.value = null
  if (name && name !== member.name) emit('rename', member.id, name)
}
</script>

<template>
  <ul class="divide-y rounded-lg border">
    <li
      v-for="member in members"
      :key="member.id"
      class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3"
      :data-member="member.name"
    >
      <div class="min-w-0 flex-1">
        <form v-if="editingId === member.id" class="flex gap-2" @submit.prevent="saveEdit(member)">
          <input
            :id="`rename-${member.id}`"
            v-model="draft"
            :aria-label="`Name for ${member.name}`"
            class="field min-w-0 flex-1"
            maxlength="60"
          />
          <Button type="submit" size="sm">Save</Button>
          <Button type="button" size="sm" variant="ghost" @click="editingId = null">Cancel</Button>
        </form>
        <template v-else>
          <span class="font-medium" :class="{ 'text-muted-foreground': !member.isActive }">
            {{ member.name }}
          </span>
          <span v-if="member.isOwner" class="ml-2 text-xs text-muted-foreground">Owner</span>
          <span v-if="!member.isActive" class="ml-2 text-xs text-muted-foreground">Inactive</span>
        </template>
      </div>

      <div v-if="!readonly && editingId !== member.id" class="flex gap-1">
        <Button
          size="icon-sm"
          variant="ghost"
          :disabled="busyId === member.id"
          :aria-label="`Rename ${member.name}`"
          :title="`Rename ${member.name}`"
          @click="startEdit(member)"
        >
          <PhPencilSimple class="size-5" aria-hidden="true" />
        </Button>
        <Button
          v-if="!member.isOwner && !member.isActive"
          size="icon-sm"
          variant="ghost"
          :disabled="busyId === member.id"
          :aria-label="`Reactivate ${member.name}`"
          :title="`Reactivate ${member.name}`"
          @click="emit('setActive', member.id, true)"
        >
          <PhUserCheck class="size-5" aria-hidden="true" />
        </Button>
        <Button
          v-if="!member.isOwner && member.isActive"
          size="icon-sm"
          variant="ghost"
          :disabled="busyId === member.id"
          :aria-label="`Deactivate ${member.name}`"
          :title="`Deactivate ${member.name}`"
          @click="ask('deactivate', member)"
        >
          <PhUserMinus class="size-5" aria-hidden="true" />
        </Button>
        <Button
          v-if="!member.isOwner"
          size="icon-sm"
          variant="ghost"
          class="text-destructive hover:bg-destructive-subtle hover:text-destructive"
          :disabled="busyId === member.id"
          :aria-label="`Delete ${member.name}`"
          :title="`Delete ${member.name}`"
          @click="ask('delete', member)"
        >
          <PhTrash class="size-5" aria-hidden="true" />
        </Button>
      </div>
    </li>
  </ul>

  <ConfirmDialog
    :open="asking"
    :title="
      pending?.kind === 'delete'
        ? `Delete ${pending.member.name}?`
        : `Deactivate ${pending?.member.name ?? ''}?`
    "
    :description="
      pending?.kind === 'delete'
        ? 'They are removed from this group for good. A member that is part of a statement can only be deactivated.'
        : 'They are left out of new statements. Their past shares stay, and you can reactivate them later.'
    "
    :confirm-label="pending?.kind === 'delete' ? 'Delete member' : 'Deactivate member'"
    :destructive="pending?.kind === 'delete'"
    @update:open="asking = $event"
    @confirm="confirm"
  />
</template>
