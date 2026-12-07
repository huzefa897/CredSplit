<script setup lang="ts">
import { PhClock, PhFileCsv } from '@phosphor-icons/vue'

// The CSV half of the files step. Only PDFs are read today, so this box shows what is coming and
// cannot be used.
</script>

<template>
  <div
    class="flex h-full min-h-48 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border bg-muted/50 px-3 py-6 text-center text-muted-foreground"
    aria-disabled="true"
    data-testid="csv-box"
  >
    <PhFileCsv class="size-9" weight="duotone" aria-hidden="true" />
    <p class="text-sm font-semibold">Statement CSV</p>
    <p class="flex items-center gap-1 text-sm">
      <PhClock class="size-4" aria-hidden="true" />
      Coming soon
    </p>
    <p class="text-xs">For now, attach the PDF.</p>
  </div>
</template>
