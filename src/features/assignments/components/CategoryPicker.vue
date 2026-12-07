<script setup lang="ts">
import { PhCheck } from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'
import type { Category } from '@/features/assignments/types/assignment'

// Pick a category, separately from who owns the transaction. "No category" clears it.
defineProps<{ categories: Category[]; selectedId: string | null }>()
defineEmits<{ select: [categoryId: string | null]; manage: [] }>()
</script>

<template>
  <div>
    <ul class="grid grid-cols-2 gap-2">
      <li v-for="c in categories" :key="c.id">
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
      <li>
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
    <Button type="button" variant="link" class="mt-3 px-0" @click="$emit('manage')">
      Manage categories
    </Button>
  </div>
</template>
