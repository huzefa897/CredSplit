<script setup lang="ts">
import { computed, ref } from 'vue'

import { PhCheck } from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'
import type { Member } from '@/features/groups'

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

function toggle(id: string) {
  chosen.value = chosen.value.includes(id)
    ? chosen.value.filter((x) => x !== id)
    : [...chosen.value, id]
}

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
    <fieldset>
      <legend class="mb-2 text-sm font-medium">Who shares this statement?</legend>
      <ul class="grid grid-cols-2 gap-2">
        <li v-for="m in members" :key="m.id">
          <button
            type="button"
            class="flex min-h-14 w-full items-center gap-2 rounded-lg border bg-card px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-muted"
            :class="
              chosen.includes(m.id) ? 'border-primary bg-primary-subtle' : 'border-border-strong'
            "
            :aria-pressed="chosen.includes(m.id)"
            @click="toggle(m.id)"
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate">{{ m.name }}</span>
              <span v-if="!m.isActive" class="block text-xs font-normal text-muted-foreground"
                >Inactive</span
              >
            </span>
            <PhCheck
              v-if="chosen.includes(m.id)"
              class="size-5 shrink-0 text-primary"
              weight="bold"
              aria-hidden="true"
            />
          </button>
        </li>
      </ul>
    </fieldset>
    <p v-if="shownError" class="text-sm text-destructive" role="alert">{{ shownError }}</p>
    <Button type="submit" :disabled="busy">Save</Button>
  </form>
</template>
