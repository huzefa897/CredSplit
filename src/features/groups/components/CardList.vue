<script setup lang="ts">
import { PhCreditCard, PhQuestion } from '@phosphor-icons/vue'

import type { GroupCard, Member } from '@/features/groups/types/group'

const props = defineProps<{ cards: GroupCard[]; members: Member[] }>()

function words(card: GroupCard): string {
  if (card.default === 'combined') return 'Shared by everyone'
  if (card.default === 'member') {
    const owner = props.members.find((m) => m.id === card.defaultMemberId)
    return owner ? `${owner.name}’s own` : 'One member’s own'
  }
  return 'Ask each time'
}
</script>

<template>
  <ul class="space-y-2" aria-label="Cards">
    <li
      v-for="card in cards"
      :key="card.id"
      class="flex items-center gap-3 rounded-lg border px-4 py-3"
      :class="card.confirmed ? 'glass' : 'border-dashed border-warning bg-warning-subtle'"
      :data-unconfirmed="card.confirmed ? undefined : true"
    >
      <PhCreditCard v-if="card.confirmed" class="size-5 text-muted-foreground" aria-hidden="true" />
      <PhQuestion v-else class="size-5 text-warning" weight="bold" aria-hidden="true" />
      <span class="font-mono font-medium tabular-nums">••{{ card.last4 }}</span>
      <span v-if="!card.confirmed" class="text-xs font-medium text-warning">Not confirmed</span>
      <span v-if="card.label" class="text-sm">{{ card.label }}</span>
      <span class="ml-auto text-sm text-muted-foreground">{{ words(card) }}</span>
    </li>
  </ul>
</template>
