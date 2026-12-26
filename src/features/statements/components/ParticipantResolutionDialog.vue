<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import BottomSheet from '@/shared/components/common/BottomSheet.vue'
import { Button } from '@/shared/ui/button'
import type { ShareHolder, ShareResolution } from '@/features/statements/types/statement'

// Removing people who already own transactions needs a decision first (A10): hand their shares to
// someone who stays, or unassign those transactions so they are done again.
const props = defineProps<{
  open: boolean
  holders: (ShareHolder & { name: string })[]
  // The people who stay.
  remaining: { id: string; name: string }[]
  busy?: boolean
  error?: string | null
}>()

const emit = defineEmits<{ resolve: [resolution: ShareResolution]; cancel: [] }>()

const choice = ref<'give' | 'unassign'>('give')
const target = ref(props.remaining[0]?.id ?? '')
watch(
  () => props.remaining,
  (people) => {
    if (!people.some((p) => p.id === target.value)) target.value = people[0]?.id ?? ''
  },
)

const total = computed(() => props.holders.reduce((sum, h) => sum + h.rows, 0))

function confirm() {
  emit(
    'resolve',
    choice.value === 'give' ? { mode: 'give', memberId: target.value } : { mode: 'unassign' },
  )
}
</script>

<template>
  <BottomSheet
    :open="open"
    title="Who takes over their transactions?"
    :description="`${total} ${total === 1 ? 'transaction is' : 'transactions are'} assigned to people you are removing.`"
    @update:open="(o) => !o && emit('cancel')"
  >
    <ul class="mb-4 text-sm">
      <li v-for="h in holders" :key="h.memberId">
        {{ h.name }}: {{ h.rows }} {{ h.rows === 1 ? 'transaction' : 'transactions' }}
      </li>
    </ul>
    <fieldset class="space-y-3">
      <legend class="sr-only">What to do with their shares</legend>
      <label class="flex items-start gap-2 text-sm">
        <input
          v-model="choice"
          type="radio"
          value="give"
          class="mt-1 size-4"
          :disabled="!remaining.length"
        />
        <span>
          Give their shares to
          <select
            v-model="target"
            class="field ml-1 inline-block w-auto"
            :disabled="choice !== 'give'"
            aria-label="Who gets the shares"
          >
            <option v-for="p in remaining" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
        </span>
      </label>
      <label class="flex items-start gap-2 text-sm">
        <input v-model="choice" type="radio" value="unassign" class="mt-1 size-4" />
        <span>Unassign those transactions, so they need assigning again</span>
      </label>
    </fieldset>
    <p v-if="error" class="mt-3 text-sm text-destructive" role="alert">{{ error }}</p>
    <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button type="button" variant="outline" :disabled="busy" @click="emit('cancel')"
        >Cancel</Button
      >
      <Button type="button" :disabled="busy" @click="confirm">Remove them</Button>
    </div>
  </BottomSheet>
</template>
