<script setup lang="ts">
import { PhCheckCircle, PhCircle, PhCircleNotch, PhWarningCircle } from '@phosphor-icons/vue'
import { computed } from 'vue'

import { Button } from '@/shared/ui/button'
import { READING_STAGES } from '@/features/statements/composables/useReadingStages'

const props = withDefaults(
  defineProps<{
    // The stage being worked on (0 to 3); the ones before it are done.
    stage: number
    // The reason a read failed: replaces the card with an alert.
    error?: string | null
    // False when sending the same file again can't help (it is not a statement, too big).
    retryable?: boolean
  }>(),
  { error: null, retryable: true },
)

const emit = defineEmits<{ retry: [] }>()

// A quarter for each finished stage. The backend gives no real percentage.
const percent = computed(() => Math.min(props.stage, READING_STAGES.length) * 25)

const RADIUS = 52
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const offset = computed(() => CIRCUMFERENCE * (1 - percent.value / 100))

function stateOf(index: number): 'done' | 'current' | 'pending' {
  if (index < props.stage) return 'done'
  return index === props.stage ? 'current' : 'pending'
}

const WORDS = { done: 'done', current: 'in progress', pending: 'waiting' } as const
</script>

<template>
  <div
    v-if="error"
    class="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive-subtle p-4"
    role="alert"
  >
    <PhWarningCircle
      class="mt-0.5 size-5 shrink-0 text-destructive"
      weight="bold"
      aria-hidden="true"
    />
    <div class="min-w-0 flex-1">
      <p class="text-sm font-medium">The statement wasn’t read</p>
      <p class="mt-1 text-sm">{{ error }}</p>
      <Button v-if="retryable" class="mt-3" variant="outline" size="sm" @click="emit('retry')">
        Retry
      </Button>
    </div>
  </div>

  <section
    v-else
    class="flex flex-col items-center rounded-lg border glass px-6 py-8 text-center"
    role="status"
    aria-live="polite"
  >
    <h2 class="text-xl font-semibold">Reading your statement</h2>
    <p class="mt-1 text-sm text-muted-foreground">This takes a few seconds.</p>

    <div class="relative mt-6 size-32">
      <svg viewBox="0 0 120 120" class="size-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" :r="RADIUS" fill="none" stroke-width="8" class="stroke-border" />
        <circle
          cx="60"
          cy="60"
          :r="RADIUS"
          fill="none"
          stroke-width="8"
          stroke-linecap="round"
          class="reading-ring stroke-brand"
          :stroke-dasharray="CIRCUMFERENCE"
          :stroke-dashoffset="offset"
        />
      </svg>
      <span
        data-percent
        class="absolute inset-0 flex items-center justify-center font-mono text-2xl font-medium tabular-nums"
      >
        {{ percent }}%
      </span>
    </div>

    <ol class="mt-6 w-full max-w-xs space-y-2 text-left">
      <li
        v-for="(name, index) in READING_STAGES"
        :key="name"
        :data-state="stateOf(index)"
        class="flex min-h-8 items-center gap-3 text-sm"
        :class="stateOf(index) === 'pending' ? 'text-muted-foreground' : ''"
      >
        <PhCheckCircle
          v-if="stateOf(index) === 'done'"
          class="size-5 shrink-0 text-success"
          weight="fill"
          aria-hidden="true"
        />
        <PhCircleNotch
          v-else-if="stateOf(index) === 'current'"
          class="size-5 shrink-0 animate-spin text-brand motion-reduce:animate-none"
          weight="bold"
          aria-hidden="true"
        />
        <PhCircle v-else class="size-5 shrink-0" aria-hidden="true" />
        <span data-stage-name :class="stateOf(index) === 'current' ? 'font-medium' : ''">
          {{ name }}
        </span>
        <span class="ml-auto text-xs text-muted-foreground">({{ WORDS[stateOf(index)] }})</span>
      </li>
    </ol>
  </section>
</template>
