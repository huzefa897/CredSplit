<script setup lang="ts">
import { computed, ref } from 'vue'
import { PhCheck } from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'
import type { Category } from '@/features/assignments/types/assignment'

// Pick a category, separately from who owns the transaction. Three show at first and "See more"
// opens the rest (with "No category"); "Manage categories" sits on the heading's line.
const props = defineProps<{
  categories: Category[]
  selectedId: string | null
  heading?: string
}>()
defineEmits<{ select: [categoryId: string | null]; manage: [] }>()

const SHOWN = 3
const expanded = ref(props.categories.findIndex((c) => c.id === props.selectedId) >= SHOWN)
const visible = computed(() =>
  expanded.value || props.categories.length <= SHOWN + 1
    ? props.categories
    : props.categories.slice(0, SHOWN),
)
const collapsible = computed(() => props.categories.length > SHOWN + 1)
</script>

<template>
  <div>
    <div class="mb-2 flex min-h-8 items-center justify-between gap-3">
      <h3 v-if="heading" class="text-sm font-medium">{{ heading }}</h3>
      <span v-else />
      <Button
        type="button"
        variant="link"
        class="h-auto min-h-8 px-0 py-0"
        @click="$emit('manage')"
      >
        Manage categories
      </Button>
    </div>
    <ul class="grid grid-cols-2 gap-2">
      <li v-for="c in visible" :key="c.id">
        <Button
          type="button"
          variant="outline"
          class="w-full justify-start"
          :class="selectedId === c.id ? 'border-primary bg-primary-subtle' : ''"
          :aria-pressed="selectedId === c.id"
          @click="$emit('select', c.id)"
        >
          <span class="truncate">{{ c.name }}</span>
          <PhCheck v-if="selectedId === c.id" class="ml-auto" weight="bold" aria-hidden="true" />
        </Button>
      </li>
      <li v-if="collapsible && !expanded">
        <Button
          type="button"
          variant="ghost"
          class="w-full justify-start"
          aria-expanded="false"
          @click="expanded = true"
        >
          See more
        </Button>
      </li>
      <li v-if="!collapsible || expanded">
        <Button
          type="button"
          variant="ghost"
          class="w-full justify-start"
          @click="$emit('select', null)"
        >
          No category
        </Button>
      </li>
    </ul>
  </div>
</template>
