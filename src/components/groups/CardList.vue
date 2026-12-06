<script setup lang="ts">
import { PhCreditCard } from '@phosphor-icons/vue'

import type { GroupCard, Member } from '@/types/group'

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
  <ul class="divide-y rounded-xl border" aria-label="Cards">
    <li v-for="card in cards" :key="card.id" class="flex items-center gap-3 px-4 py-3">
      <PhCreditCard class="size-5 text-muted-foreground" aria-hidden="true" />
      <span class="font-medium tabular-nums">••{{ card.last4 }}</span>
      <span v-if="card.label" class="text-sm">{{ card.label }}</span>
      <span class="ml-auto text-sm text-muted-foreground">{{ words(card) }}</span>
    </li>
  </ul>
</template>
