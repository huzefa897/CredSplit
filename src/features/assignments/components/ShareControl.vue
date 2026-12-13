<script setup lang="ts">
import { computed } from 'vue'
import { PhCheck } from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'
import SplitByShares from '@/features/assignments/components/SplitByShares.vue'
import type { Allocation, ShareHolding } from '@/features/assignments/types/assignment'

// Who owns a transaction, as shares. The quick buttons are the shortcuts (one person, or
// Combined: one share each); "Split by shares" is for anything else, e.g. a dinner for ten where
// one person holds 9 shares because they collected from 8 outsiders. The preview is the same
// split the backend does; the backend's answer is what counts.
const props = defineProps<{
  participants: { id: string; name: string }[]
  // null for several transactions at once: there is no one amount to preview.
  amountCents: number | null
  current: ShareHolding[]
  disabled?: boolean
  // The parent shows the split view itself (the card flips); the link then only says so.
  externalSplit?: boolean
}>()

const emit = defineEmits<{ assign: [allocation: Allocation]; split: [] }>()

// True while the split-by-shares view is showing (the card hides its own footer then).
const splitting = defineModel<boolean>('splitting', { default: false })

const soloOf = computed(() => {
  const only = props.current[0]
  return props.current.length === 1 && only?.shares === 1 ? only.memberId : null
})
const isCombined = computed(
  () =>
    props.participants.length > 1 &&
    props.current.length === props.participants.length &&
    props.current.every((h) => h.shares === 1),
)
</script>

<template>
  <div class="space-y-4">
    <SplitByShares
      v-if="splitting && participants.length > 1"
      :participants="participants"
      :amount-cents="amountCents"
      :current="current"
      :disabled="disabled"
      @assign="
        (a) => {
          splitting = false
          emit('assign', a)
        }
      "
      @back="splitting = false"
    />
    <div
      v-else
      class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2"
      role="group"
      aria-label="Assign to"
    >
      <Button
        v-for="(p, i) in participants"
        :key="p.id"
        type="button"
        variant="outline"
        class="h-auto min-h-11 min-w-0 justify-start px-3 py-2 text-left whitespace-normal"
        :class="soloOf === p.id ? 'border-primary bg-primary-subtle' : ''"
        :disabled="disabled"
        :aria-pressed="soloOf === p.id"
        :aria-keyshortcuts="i < 9 ? String(i + 1) : undefined"
        @click="emit('assign', { member: p.id })"
      >
        <span class="min-w-0 break-words">{{ p.name }}</span>
        <PhCheck v-if="soloOf === p.id" class="ml-auto" weight="bold" aria-hidden="true" />
      </Button>
      <Button
        v-if="participants.length > 1"
        type="button"
        variant="outline"
        class="h-auto min-h-11 min-w-0 justify-start px-3 py-2 text-left whitespace-normal"
        :class="isCombined ? 'border-primary bg-primary-subtle' : ''"
        :disabled="disabled"
        :aria-pressed="isCombined"
        aria-keyshortcuts="g"
        @click="emit('assign', { combined: true })"
      >
        <span class="min-w-0 break-words">Combined</span>
        <PhCheck v-if="isCombined" class="ml-auto" weight="bold" aria-hidden="true" />
      </Button>
    </div>

    <div v-if="!splitting || participants.length < 2">
      <div class="flex min-h-9 items-center justify-between gap-2">
        <Button
          v-if="participants.length > 1"
          type="button"
          variant="link"
          size="sm"
          class="px-0"
          @click="externalSplit ? emit('split') : (splitting = true)"
        >
          Split by shares
        </Button>
        <span v-else />
        <slot name="aside" />
      </div>
    </div>
  </div>
</template>
