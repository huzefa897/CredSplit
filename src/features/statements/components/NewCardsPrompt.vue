<script setup lang="ts">
import { PhQuestion } from '@phosphor-icons/vue'
import { ref } from 'vue'

import { Button } from '@/shared/ui/button'
import type { CardDefault, GroupCard, Member } from '@/features/groups/types/group'

// Cards first seen on a statement: say what each is for, or skip, which means "ask each time".
// A default only suggests; nothing is assigned until a person confirms it.
const props = defineProps<{
  cards: GroupCard[]
  members: Member[]
  busy?: boolean
  error?: string | null
}>()

const emit = defineEmits<{
  save: [cardId: string, value: { default: CardDefault; defaultMemberId: string | null }]
}>()

// 'combined', 'ask' or a member's id.
const choice = ref<Record<string, string>>(
  Object.fromEntries(props.cards.map((c) => [c.id, c.defaultMemberId ?? c.default])),
)

function save(card: GroupCard) {
  const value = choice.value[card.id] ?? 'ask'
  if (value === 'combined' || value === 'ask')
    emit('save', card.id, { default: value, defaultMemberId: null })
  else emit('save', card.id, { default: 'member', defaultMemberId: value })
}
</script>

<template>
  <ul class="space-y-2" aria-label="New cards">
    <li
      v-for="card in cards"
      :key="card.id"
      class="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-warning bg-warning-subtle px-4 py-3"
      data-unconfirmed
    >
      <PhQuestion class="size-5 shrink-0 text-warning" weight="bold" aria-hidden="true" />
      <span class="font-mono font-medium tabular-nums">••{{ card.last4 }}</span>
      <span class="text-xs font-medium text-warning">Not confirmed</span>
      <label class="sr-only" :for="`card-${card.id}`">What card ••{{ card.last4 }} is for</label>
      <select :id="`card-${card.id}`" v-model="choice[card.id]" class="field">
        <option value="ask">Ask me each time</option>
        <option value="combined">Shared by everyone</option>
        <option v-for="m in members" :key="m.id" :value="m.id">{{ m.name }}’s own</option>
      </select>
      <Button size="sm" :disabled="busy" @click="save(card)">Save</Button>
      <Button
        size="sm"
        variant="ghost"
        :disabled="busy"
        @click="emit('save', card.id, { default: 'ask', defaultMemberId: null })"
      >
        Skip
      </Button>
    </li>
  </ul>
  <p v-if="error" class="mt-2 text-sm text-destructive" role="alert">{{ error }}</p>
</template>
