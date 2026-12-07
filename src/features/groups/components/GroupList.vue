<script setup lang="ts">
import { PhCaretRight } from '@phosphor-icons/vue'

import type { Group } from '@/features/groups/types/group'

defineProps<{ groups: Group[] }>()

const emit = defineEmits<{ open: [id: string] }>()
</script>

<template>
  <ul class="divide-y rounded-lg border">
    <li v-for="group in groups" :key="group.id">
      <button
        type="button"
        class="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
        @click="emit('open', group.id)"
      >
        <span class="flex-1 truncate font-medium">{{ group.name }}</span>
        <span class="text-sm text-muted-foreground">
          {{ group.activeMemberCount }}
          {{ group.activeMemberCount === 1 ? 'active member' : 'active members' }}
        </span>
        <PhCaretRight class="size-4 text-muted-foreground" weight="bold" />
      </button>
    </li>
  </ul>
</template>
