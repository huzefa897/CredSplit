<script setup lang="ts">
import { PhArrowUUpLeft } from '@phosphor-icons/vue'

import { Button } from '@/components/ui/button'

// The bar a screen pins where the nav is (AppLayout's `bar` slot): the curved Back arrow first,
// then the screen's own actions.
defineProps<{ label?: string }>()
defineEmits<{ back: [] }>()
</script>

<template>
  <div class="flex gap-1" role="toolbar" aria-label="Page actions">
    <Button
      class="h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs"
      variant="ghost"
      :title="label ?? 'Back'"
      @click="$emit('back')"
    >
      <PhArrowUUpLeft class="size-5" aria-hidden="true" />
      Back
    </Button>
    <slot />
  </div>
</template>
