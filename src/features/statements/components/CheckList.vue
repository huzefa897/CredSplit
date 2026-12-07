<script setup lang="ts">
import { PhCheckCircle, PhXCircle } from '@phosphor-icons/vue'

import type { StatementCheck } from '@/features/statements/types/statement'

defineProps<{ checks: StatementCheck[] }>()

// What each of the five checks asks, in words.
const LABELS: Record<string, string> = {
  balance_chain: 'Each row’s balance follows from the one before',
  statement_arithmetic: 'Opening balance plus the rows equals the closing balance',
  declared_totals: 'The totals printed on the statement match the rows',
  coverage: 'Every dated line of the PDF is a row',
  row_sanity: 'Each row agrees with its own line in the PDF',
}
</script>

<template>
  <ul class="space-y-2" aria-label="Checks">
    <li
      v-for="check in checks"
      :key="check.name"
      class="flex items-start gap-2 text-sm"
      :data-check="check.name"
      :data-passed="check.passed"
    >
      <PhCheckCircle
        v-if="check.passed"
        class="mt-0.5 size-4 shrink-0 text-success"
        weight="fill"
        aria-label="Passed"
      />
      <PhXCircle
        v-else
        class="mt-0.5 size-4 shrink-0 text-destructive"
        weight="fill"
        aria-label="Failed"
      />
      <div>
        <span :class="{ 'font-medium': !check.passed }">{{
          LABELS[check.name] ?? check.name
        }}</span>
        <p v-if="!check.passed" class="text-muted-foreground">{{ check.detail }}</p>
      </div>
    </li>
  </ul>
</template>
