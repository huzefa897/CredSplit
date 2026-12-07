<script setup lang="ts">
import { computed } from 'vue'

import type { StatementRow } from '@/features/statements/types/statement'
import { formatCents } from '@/shared/utils/money'

const props = defineProps<{ rows: StatementRow[] }>()

const sum = (kinds: string[]) =>
  props.rows.filter((r) => kinds.includes(r.kind)).reduce((total, r) => total + r.amountCents, 0)

const lines = computed(() => [
  { label: 'Purchases', cents: sum(['purchase']) },
  { label: 'Fees and interest', cents: sum(['fee', 'interest']) },
  { label: 'Refunds', cents: sum(['refund']) },
  { label: 'Payments', cents: sum(['payment']) },
])
</script>

<template>
  <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
    <div v-for="l in lines" :key="l.label" class="rounded-lg border p-3">
      <dt class="text-xs text-muted-foreground">{{ l.label }}</dt>
      <dd class="font-semibold tabular-nums">{{ formatCents(l.cents) }}</dd>
    </div>
  </dl>
</template>
