<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { PhCheck, PhMinus } from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'
import { formatCents } from '@/shared/utils/money'
import { MAX_TOTAL_SHARES, splitCents } from '@/features/assignments/utils/split'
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
}>()

const emit = defineEmits<{ assign: [allocation: Allocation] }>()

const custom = ref(false)
const counts = ref<Record<string, number>>({})
const countOf = (id: string) => counts.value[id] ?? 0

function resetCounts() {
  counts.value = Object.fromEntries(
    props.participants.map((p) => [
      p.id,
      props.current.find((h) => h.memberId === p.id)?.shares ?? 0,
    ]),
  )
}
watch(() => [props.current, props.participants], resetCounts, { immediate: true })

const total = computed(() => Object.values(counts.value).reduce((a, b) => a + b, 0))
const valid = computed(() => total.value >= 1 && total.value <= MAX_TOTAL_SHARES)

const preview = computed<Record<string, number>>(() => {
  if (!valid.value || props.amountCents === null) return {}
  const held = props.participants.filter((p) => countOf(p.id) > 0)
  const parts = splitCents(
    props.amountCents,
    held.map((p) => countOf(p.id)),
  )
  return Object.fromEntries(held.map((p, i) => [p.id, parts[i] ?? 0]))
})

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

function bump(id: string, by: number) {
  counts.value = { ...counts.value, [id]: Math.max(0, countOf(id) + by) }
}

function applyCustom() {
  if (!valid.value) return
  const shares = Object.fromEntries(Object.entries(counts.value).filter(([, n]) => n > 0))
  emit('assign', { shares })
}
</script>

<template>
  <div class="space-y-3">
    <form
      v-if="custom && participants.length > 1"
      class="space-y-2"
      aria-label="Split by shares"
      @submit.prevent="applyCustom"
    >
      <ul class="space-y-2">
        <li v-for="p in participants" :key="p.id" class="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            class="min-w-0 flex-1 justify-start px-3"
            :class="countOf(p.id) > 0 ? 'border-primary bg-primary-subtle' : ''"
            :aria-label="`More shares for ${p.name}`"
            @click="bump(p.id, 1)"
          >
            <span class="truncate">{{ p.name }}</span>
            <span class="ml-auto flex shrink-0 items-center gap-2">
              <span
                v-if="preview[p.id] !== undefined"
                class="font-mono text-xs font-normal text-muted-foreground"
                >{{ formatCents(preview[p.id] ?? 0) }}</span
              >
              <span class="font-mono font-semibold tabular-nums" :data-testid="`shares-${p.id}`">{{
                counts[p.id]
              }}</span>
            </span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            :aria-label="`Fewer shares for ${p.name}`"
            :disabled="!countOf(p.id)"
            @click="bump(p.id, -1)"
          >
            <PhMinus aria-hidden="true" />
          </Button>
        </li>
      </ul>
      <p v-if="!valid" class="text-sm text-destructive" role="alert">
        Give out between 1 and {{ MAX_TOTAL_SHARES }} shares in all.
      </p>
      <Button type="submit" size="sm" :disabled="disabled || !valid">Apply split</Button>
    </form>
    <div v-else class="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Assign to">
      <Button
        v-for="(p, i) in participants"
        :key="p.id"
        type="button"
        variant="outline"
        class="min-w-0 justify-start px-3"
        :class="soloOf === p.id ? 'border-primary bg-primary-subtle' : ''"
        :disabled="disabled"
        :aria-pressed="soloOf === p.id"
        :aria-keyshortcuts="i < 9 ? String(i + 1) : undefined"
        @click="emit('assign', { member: p.id })"
      >
        <span class="truncate">{{ p.name }}</span>
        <PhCheck v-if="soloOf === p.id" class="ml-auto" weight="bold" aria-hidden="true" />
      </Button>
      <Button
        v-if="participants.length > 1"
        type="button"
        variant="outline"
        class="min-w-0 justify-start px-3"
        :class="isCombined ? 'border-primary bg-primary-subtle' : ''"
        :disabled="disabled"
        :aria-pressed="isCombined"
        aria-keyshortcuts="g"
        @click="emit('assign', { combined: true })"
      >
        <span class="truncate">Combined</span>
        <PhCheck v-if="isCombined" class="ml-auto" weight="bold" aria-hidden="true" />
      </Button>
    </div>

    <div>
      <div class="flex min-h-9 items-center justify-between gap-2">
        <Button
          v-if="participants.length > 1"
          type="button"
          variant="link"
          size="sm"
          class="px-0"
          :aria-expanded="custom"
          @click="custom = !custom"
        >
          Split by shares
        </Button>
        <span v-else />
        <slot name="aside" />
      </div>
    </div>
  </div>
</template>
