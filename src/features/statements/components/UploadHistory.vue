<script setup lang="ts">
import type { UploadAttempt } from '@/features/statements/types/statement'
import { formatDateTime } from '@/shared/utils/dates'

defineProps<{ attempts: UploadAttempt[] }>()

const RESULT: Record<string, string> = {
  verified: 'Verified',
  in_review: 'Needs review',
  refused: 'Refused',
}
</script>

<template>
  <ul class="divide-y rounded-lg border text-sm" aria-label="Upload history">
    <li v-for="a in attempts" :key="a.id" class="flex flex-wrap items-center gap-x-3 px-4 py-2">
      <span class="min-w-0 flex-1 truncate">{{ a.fileName }}</span>
      <span class="text-muted-foreground">{{ RESULT[a.result] ?? a.result }}</span>
      <span class="text-xs text-muted-foreground">{{ formatDateTime(a.at) }}</span>
    </li>
  </ul>
</template>
