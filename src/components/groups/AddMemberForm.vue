<script setup lang="ts">
import { ref } from 'vue'

import { Button } from '@/components/ui/button'

defineProps<{ busy?: boolean; error?: string | null }>()

const emit = defineEmits<{ add: [name: string]; cancel: [] }>()

const name = ref('')

function cancel() {
  name.value = ''
  emit('cancel')
}

function submit() {
  const trimmed = name.value.trim()
  if (trimmed) emit('add', trimmed)
}

// The parent clears it once the backend has accepted the member.
defineExpose({ reset: () => (name.value = '') })
</script>

<template>
  <form class="space-y-2" @submit.prevent="submit">
    <label class="sr-only" for="new-member-name">Add a member</label>
    <div class="flex gap-2">
      <input
        id="new-member-name"
        v-model="name"
        class="field min-w-0 flex-1"
        maxlength="60"
        autocomplete="off"
        placeholder="Add a member"
      />
      <Button type="submit" :disabled="busy || !name.trim()">Add</Button>
      <Button type="button" variant="ghost" @click="cancel">Cancel</Button>
    </div>
    <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>
  </form>
</template>
