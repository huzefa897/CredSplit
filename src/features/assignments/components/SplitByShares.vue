<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { PhArrowLeft, PhMinus, PhPlus } from '@phosphor-icons/vue'

import { Button } from '@/shared/ui/button'
import { formatCents } from '@/shared/utils/money'
import { useAssignmentsStore } from '@/features/assignments/stores/assignments'
import { MAX_TOTAL_SHARES } from '@/features/assignments/utils/shares'
import type { Allocation, ShareHolding } from '@/features/assignments/types/assignment'

// Anything other than one person or Combined, e.g. a dinner for ten where one person holds 9
// shares because they collected from 8 outsiders. The amounts shown are the backend's own split,
// asked for as the shares change (nothing is saved); the browser does no division.
const props = defineProps<{
  participants: { id: string; name: string }[]
  // null for several transactions at once: there is no one amount to preview.
  amountCents: number | null
  current: ShareHolding[]
  disabled?: boolean
}>()

const emit = defineEmits<{ assign: [allocation: Allocation]; back: [] }>()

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

const store = useAssignmentsStore()
const preview = ref<Record<string, number>>({})
const allocated = ref<number | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let asked = 0

// Ask the backend what these shares give each person, a moment after the last tap; an answer to
// an older question is dropped, and a failed one just leaves the amounts blank.
function refreshPreview() {
  clearTimeout(timer)
  const mine = ++asked
  if (!valid.value || props.amountCents === null) {
    preview.value = {}
    allocated.value = null
    return
  }
  const amount = props.amountCents
  const shares = Object.fromEntries(Object.entries(counts.value).filter(([, n]) => n > 0))
  timer = setTimeout(async () => {
    try {
      const answer = await store.previewSplit(amount, { shares })
      if (mine !== asked) return
      preview.value = Object.fromEntries(
        (answer?.parts ?? []).map((p) => [p.memberId, p.amountCents ?? 0]),
      )
      allocated.value = answer?.allocatedCents ?? null
    } catch {
      if (mine !== asked) return
      preview.value = {}
      allocated.value = null
    }
  }, 150)
}
watch([counts, () => props.amountCents], refreshPreview, { deep: true, immediate: true })
onBeforeUnmount(() => {
  clearTimeout(timer)
  asked += 1
})

function bump(id: string, by: number) {
  counts.value = { ...counts.value, [id]: Math.max(0, countOf(id) + by) }
}

function apply() {
  if (!valid.value) return
  const shares = Object.fromEntries(Object.entries(counts.value).filter(([, n]) => n > 0))
  emit('assign', { shares })
}
</script>

<template>
  <form class="flex h-full min-h-0 flex-col" aria-label="Split by shares" @submit.prevent="apply">
    <h3 class="text-base font-semibold">Split by shares</h3>
    <div class="mt-2 min-h-0 flex-1 overflow-y-auto">
      <table class="w-full text-sm">
        <thead class="text-left text-muted-foreground">
          <tr class="border-b">
            <th scope="col" class="py-1.5 font-medium">Member</th>
            <th scope="col" class="py-1.5 text-center font-medium">Shares</th>
            <th v-if="amountCents !== null" scope="col" class="py-1.5 text-right font-medium">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in participants" :key="p.id" class="border-b">
            <td class="max-w-0 min-w-0 truncate py-1.5 pr-2">{{ p.name }}</td>
            <td class="py-1.5">
              <div
                class="mx-auto flex w-fit items-center overflow-hidden rounded-lg border bg-card"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  class="rounded-none"
                  :aria-label="`Fewer shares for ${p.name}`"
                  :disabled="!countOf(p.id)"
                  @click="bump(p.id, -1)"
                >
                  <PhMinus aria-hidden="true" />
                </Button>
                <span
                  class="w-8 border-x text-center font-mono tabular-nums"
                  :data-testid="`shares-${p.id}`"
                  >{{ counts[p.id] }}</span
                >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  class="rounded-none"
                  :aria-label="`More shares for ${p.name}`"
                  @click="bump(p.id, 1)"
                >
                  <PhPlus aria-hidden="true" />
                </Button>
              </div>
            </td>
            <td v-if="amountCents !== null" class="py-1.5 text-right font-mono tabular-nums">
              {{ allocated === null ? '—' : formatCents(preview[p.id] ?? 0) }}
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr class="font-medium">
            <td class="py-2" :colspan="amountCents !== null ? 2 : 1">
              {{ total }} {{ total === 1 ? 'share' : 'shares' }} total
            </td>
            <td v-if="amountCents !== null" class="py-2 text-right font-mono tabular-nums">
              {{ allocated === null ? '—' : formatCents(allocated) }} allocated
            </td>
          </tr>
        </tfoot>
      </table>
      <p v-if="total > MAX_TOTAL_SHARES" class="text-sm text-destructive" role="alert">
        Give out at most {{ MAX_TOTAL_SHARES }} shares in all.
      </p>
    </div>
    <div class="mt-1 flex shrink-0 items-center justify-between border-t pt-3">
      <Button type="button" variant="ghost" @click="emit('back')">
        <PhArrowLeft aria-hidden="true" />Back
      </Button>
      <Button type="submit" :disabled="disabled || !valid">Apply split</Button>
    </div>
  </form>
</template>
