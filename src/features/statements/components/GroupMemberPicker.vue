<script setup lang="ts">
import { PhCaretDown, PhCheckCircle, PhCircle } from '@phosphor-icons/vue'

import SkeletonRows from '@/shared/components/common/SkeletonRows.vue'
import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import { Button } from '@/shared/ui/button'
import type { Group, Member } from '@/features/groups/types/group'

// The groups as a list that opens in place: choosing one shows its members as rows to tick
// (a tinted row with a check glyph and the word "Sharing" is a chosen one; colour is never alone).
defineProps<{
  groups: Group[]
  // The open group, its members once loaded, and who is chosen.
  openId: string | null
  members: Member[] | null
  membersError?: string | null
  selectedIds: string[]
}>()

const emit = defineEmits<{
  open: [groupId: string]
  toggle: [memberId: string]
  continue: []
  retry: []
}>()
</script>

<template>
  <ul class="divide-y rounded-lg border">
    <li v-for="group in groups" :key="group.id">
      <button
        type="button"
        class="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
        :aria-expanded="openId === group.id"
        :aria-controls="`members-${group.id}`"
        @click="emit('open', group.id)"
      >
        <span class="flex-1 truncate font-medium">{{ group.name }}</span>
        <span class="text-sm text-muted-foreground">
          {{ group.activeMemberCount }}
          {{ group.activeMemberCount === 1 ? 'active member' : 'active members' }}
        </span>
        <PhCaretDown
          class="size-4 text-muted-foreground transition-transform"
          :class="{ 'rotate-180': openId === group.id }"
          weight="bold"
          aria-hidden="true"
        />
      </button>

      <div
        v-if="openId === group.id"
        :id="`members-${group.id}`"
        class="animate-rise-in space-y-2 border-t bg-muted/30 p-3"
      >
        <p class="px-1 text-sm font-medium">Who shares this statement?</p>
        <div v-if="membersError" role="alert" class="px-1">
          <p class="text-sm text-destructive">{{ membersError }}</p>
          <Button class="mt-2" variant="outline" size="sm" @click="emit('retry')">Try again</Button>
        </div>
        <LoadingRegion v-else-if="!members" label="Loading the members…">
          <SkeletonRows :rows="3" />
        </LoadingRegion>
        <template v-else>
          <ul class="space-y-1.5" aria-label="Members">
            <li v-for="m in members" :key="m.id">
              <button
                type="button"
                class="flex min-h-11 w-full items-center gap-3 rounded-md border px-3 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                :class="
                  selectedIds.includes(m.id)
                    ? 'border-primary bg-primary-subtle text-foreground ring-1 ring-primary'
                    : 'bg-card hover:bg-muted/60'
                "
                :aria-pressed="selectedIds.includes(m.id)"
                @click="emit('toggle', m.id)"
              >
                <component
                  :is="selectedIds.includes(m.id) ? PhCheckCircle : PhCircle"
                  class="size-5 shrink-0"
                  :class="selectedIds.includes(m.id) ? 'text-primary' : 'text-muted-foreground'"
                  :weight="selectedIds.includes(m.id) ? 'fill' : 'regular'"
                  aria-hidden="true"
                />
                <span class="flex-1 truncate font-medium">{{ m.name }}</span>
                <span v-if="!m.isActive" class="text-xs opacity-80">inactive</span>
                <span v-if="selectedIds.includes(m.id)" class="text-xs font-medium text-primary"
                  >Sharing</span
                >
              </button>
            </li>
          </ul>
          <p v-if="selectedIds.length === 0" class="px-1 text-sm text-destructive" role="alert">
            Choose at least one person.
          </p>
          <Button class="w-full" :disabled="selectedIds.length === 0" @click="emit('continue')">
            Continue with {{ selectedIds.length }}
            {{ selectedIds.length === 1 ? 'person' : 'people' }}
          </Button>
        </template>
      </div>
    </li>
  </ul>
</template>
