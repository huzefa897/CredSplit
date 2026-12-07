<script setup lang="ts">
import { computed, ref } from 'vue'

import { Button } from '@/shared/ui/button'
import type { Member } from '@/features/groups/types/group'

// Who took part in this statement's spending. Active members start ticked; at least one is needed.
const props = defineProps<{
  members: Member[]
  // The ids saved on the statement; empty until someone chose.
  selectedIds: string[]
  busy?: boolean
  error?: string | null
}>()

const emit = defineEmits<{ save: [memberIds: string[]] }>()

const chosen = ref<string[]>(
  props.selectedIds.length
    ? [...props.selectedIds]
    : props.members.filter((m) => m.isActive).map((m) => m.id),
)
const problem = ref<string | null>(null)
const shownError = computed(() => problem.value ?? props.error ?? null)

function submit() {
  if (chosen.value.length === 0) problem.value = 'Choose at least one person.'
  else {
    problem.value = null
    emit('save', [...chosen.value])
  }
}
</script>

<template>
  <form class="space-y-3" @submit.prevent="submit">
    <fieldset class="space-y-2">
      <legend class="mb-1 text-sm font-medium">Who shares this statement?</legend>
      <label v-for="m in members" :key="m.id" class="flex items-center gap-2 text-sm">
        <input v-model="chosen" type="checkbox" :value="m.id" class="size-4" />
        <span>{{ m.name }}</span>
        <span v-if="!m.isActive" class="text-xs text-muted-foreground">(inactive)</span>
      </label>
    </fieldset>
    <p v-if="shownError" class="text-sm text-destructive" role="alert">{{ shownError }}</p>
    <Button type="submit" size="sm" :disabled="busy">Save people</Button>
  </form>
</template>
