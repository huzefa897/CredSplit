<script setup lang="ts">
import { PhCheckCircle, PhCircle, PhCircleHalf } from '@phosphor-icons/vue'

type Step = 'bank' | 'group' | 'files' | 'members' | 'assign' | 'complete'

const props = defineProps<{
  current: Step
  // The chosen bank's name, shown under the first step.
  bank?: string
}>()

const STEPS: { id: Step; name: string }[] = [
  { id: 'bank', name: 'Bank' },
  { id: 'group', name: 'Group' },
  { id: 'files', name: 'Files' },
  { id: 'members', name: 'Members' },
  { id: 'assign', name: 'Assign' },
  { id: 'complete', name: 'Complete' },
]

function stateOf(id: Step): 'done' | 'current' | 'upcoming' {
  const order = STEPS.findIndex((s) => s.id === id)
  const now = STEPS.findIndex((s) => s.id === props.current)
  if (order < now) return 'done'
  return order === now ? 'current' : 'upcoming'
}

const WORDS = { done: 'done', current: 'now', upcoming: 'next' } as const
</script>

<template>
  <ol class="mb-6 grid grid-cols-6 gap-2" aria-label="Steps">
    <li
      v-for="step in STEPS"
      :key="step.id"
      :data-state="stateOf(step.id)"
      :aria-current="stateOf(step.id) === 'current' ? 'step' : undefined"
      class="flex flex-col items-center gap-1 border-t-2 pt-2 text-center text-xs"
      :class="
        stateOf(step.id) === 'upcoming'
          ? 'border-border text-muted-foreground'
          : 'border-brand text-foreground'
      "
    >
      <PhCheckCircle
        v-if="stateOf(step.id) === 'done'"
        class="size-5 text-success"
        weight="fill"
        aria-hidden="true"
      />
      <PhCircleHalf
        v-else-if="stateOf(step.id) === 'current'"
        class="size-5 text-brand"
        weight="fill"
        aria-hidden="true"
      />
      <PhCircle v-else class="size-5" aria-hidden="true" />
      <span
        data-step-name
        :class="stateOf(step.id) === 'current' ? 'font-semibold' : 'font-medium'"
      >
        {{ step.name }}
      </span>
      <span class="text-[11px] text-muted-foreground">
        <template v-if="step.id === 'bank' && bank">{{ bank }} · </template>({{
          WORDS[stateOf(step.id)]
        }})
      </span>
    </li>
  </ol>
</template>
