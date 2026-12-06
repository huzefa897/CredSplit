<script setup lang="ts">
import { ref } from 'vue'

import { Button } from '@/components/ui/button'

defineProps<{ busy?: boolean; error?: string | null }>()

const emit = defineEmits<{ add: [name: string] }>()

const name = ref('')

function submit() {
  const trimmed = name.value.trim()
  if (trimmed) emit('add', trimmed)
}

// The parent clears it once the backend has accepted the member.
defineExpose({ reset: () => (name.value = '') })
</script>

<template>
  <form class="space-y-2" @submit.prevent="submit">
    <label class="text-sm font-medium" for="new-member-name">Add a member</label>
    <div class="flex gap-2">
      <input
        id="new-member-name"
        v-model="name"
        class="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        maxlength="60"
        autocomplete="off"
        placeholder="Name"
      />
      <Button type="submit" :disabled="busy || !name.trim()">Add</Button>
    </div>
    <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>
  </form>
</template>
