<script setup lang="ts">
import { ref } from 'vue'

import { Button } from '@/shared/ui/button'
import TimeZonePicker from '@/features/groups/components/TimeZonePicker.vue'
import { timeZoneOptions } from '@/features/groups/utils/timeZones'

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

const zones = timeZoneOptions(props.initialTimeZone)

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
        class="field w-full"
        maxlength="80"
        required
        autocomplete="off"
        placeholder="e.g. Flat 12"
      />
    </div>

    <div class="space-y-1.5">
      <label class="text-sm font-medium" for="group-time-zone">Time zone</label>
      <TimeZonePicker id="group-time-zone" v-model="timeZone" :zones="zones" />
    </div>

    <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>

    <div class="flex gap-2">
      <Button type="submit" :disabled="busy || !name.trim()">{{ submitLabel }}</Button>
      <Button type="button" variant="ghost" @click="emit('cancel')">Cancel</Button>
    </div>
  </form>
</template>
