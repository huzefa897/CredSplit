<script setup lang="ts">
import { ref } from 'vue'

import { Button } from '@/components/ui/button'

const props = defineProps<{
  submitLabel: string
  initialName?: string
  initialTimeZone: string
  busy?: boolean
  // The backend's refusal, shown inline; what was typed stays.
  error?: string | null
}>()

const emit = defineEmits<{ submit: [value: { name: string; timeZone: string }]; cancel: [] }>()

const name = ref(props.initialName ?? '')
const timeZone = ref(props.initialTimeZone)

const zones = (() => {
  // Not in every TypeScript lib yet; every current browser has it.
  const all = (
    Intl as unknown as { supportedValuesOf(key: 'timeZone'): string[] }
  ).supportedValuesOf('timeZone')
  return all.includes(props.initialTimeZone) ? all : [props.initialTimeZone, ...all]
})()

function submit() {
  emit('submit', { name: name.value.trim(), timeZone: timeZone.value })
}
</script>

<template>
  <form class="space-y-4" @submit.prevent="submit">
    <div class="space-y-1.5">
      <label class="text-sm font-medium" for="group-name">Group name</label>
      <input
        id="group-name"
        v-model="name"
        class="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        maxlength="80"
        required
        autocomplete="off"
        placeholder="e.g. Flat 12"
      />
    </div>

    <div class="space-y-1.5">
      <label class="text-sm font-medium" for="group-time-zone">Time zone</label>
      <select
        id="group-time-zone"
        v-model="timeZone"
        class="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <option v-for="zone in zones" :key="zone" :value="zone">{{ zone }}</option>
      </select>
    </div>

    <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>

    <div class="flex gap-2">
      <Button type="submit" :disabled="busy || !name.trim()">{{ submitLabel }}</Button>
      <Button type="button" variant="ghost" @click="emit('cancel')">Cancel</Button>
    </div>
  </form>
</template>
