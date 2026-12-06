<script setup lang="ts">
import { Button } from '@/components/ui/button'

defineProps<{ busy?: boolean }>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()
</script>

<template>
  <div class="rounded-xl border border-destructive/30 bg-destructive/5 p-4" role="alertdialog">
    <p class="text-sm">
      Discard this statement? Its rows, corrections and the kept PDF are deleted for good. The
      history keeps a line saying it was discarded.
    </p>
    <div class="mt-3 flex gap-2">
      <Button variant="destructive" size="sm" :disabled="busy" @click="emit('confirm')">
        Discard statement
      </Button>
      <Button variant="ghost" size="sm" @click="emit('cancel')">Cancel</Button>
    </div>
  </div>
</template>
