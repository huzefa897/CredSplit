<script setup lang="ts">
import { computed } from 'vue'

import type { Progress } from '@/features/assignments/types/assignment'

// "84 of 120 assigned, 9 skipped": only assigned counts as done (A4); suggested and skipped are
// named separately because they block finalising. Always the real count of the rows.
const props = defineProps<{ progress: Progress }>()

const percent = computed(() =>
  props.progress.total === 0
    ? 0
    : Math.round((props.progress.assigned / props.progress.total) * 100),
)
</script>

<template>
  <div>
    <div class="flex min-h-5 items-center justify-between gap-3">
      <p class="text-sm" data-testid="progress-text">
        <span class="font-mono font-medium tabular-nums"
          >{{ progress.assigned }} of {{ progress.total }}</span
        >
        assigned<template v-if="progress.skipped">, {{ progress.skipped }} skipped</template
        ><template v-if="progress.suggested">, {{ progress.suggested }} suggested</template>
      </p>
      <slot name="status" />
    </div>
    <div
      class="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-label="Transactions assigned"
      :aria-valuemin="0"
      :aria-valuemax="progress.total"
      :aria-valuenow="progress.assigned"
      :aria-valuetext="`${progress.assigned} of ${progress.total} assigned`"
    >
      <div
        class="h-full rounded-full bg-primary transition-[width]"
        :style="{ width: `${percent}%` }"
      />
    </div>
  </div>
</template>
