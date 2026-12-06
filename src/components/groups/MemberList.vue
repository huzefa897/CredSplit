<script setup lang="ts">
import { nextTick, ref } from 'vue'

import { Button } from '@/components/ui/button'
import type { Member } from '@/types/group'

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
  <ul class="divide-y rounded-xl border">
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
            class="h-8 min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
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
          size="sm"
          variant="ghost"
          :disabled="busyId === member.id"
          :aria-label="`Rename ${member.name}`"
          @click="startEdit(member)"
        >
          Rename
        </Button>
        <Button
          v-if="!member.isOwner"
          size="sm"
          variant="ghost"
          :disabled="busyId === member.id"
          :aria-label="`${member.isActive ? 'Deactivate' : 'Reactivate'} ${member.name}`"
          @click="emit('setActive', member.id, !member.isActive)"
        >
          {{ member.isActive ? 'Deactivate' : 'Reactivate' }}
        </Button>
        <Button
          v-if="!member.isOwner"
          size="sm"
          variant="destructive"
          :disabled="busyId === member.id"
          :aria-label="`Delete ${member.name}`"
          @click="emit('remove', member.id)"
        >
          Delete
        </Button>
      </div>
    </li>
  </ul>
</template>
