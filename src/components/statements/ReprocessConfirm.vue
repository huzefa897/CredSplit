<script setup lang="ts">
import { Button } from '@/components/ui/button'

defineProps<{ busy?: boolean }>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()
</script>

<template>
  <div class="rounded-xl border border-destructive/30 bg-destructive/5 p-4" role="alertdialog">
    <p class="text-sm">
      Read the PDF again with the latest parser? Every correction made so far is dropped, and the
      history says how many.
    </p>
    <div class="mt-3 flex gap-2">
      <Button variant="destructive" size="sm" :disabled="busy" @click="emit('confirm')">
        Re-read the PDF
      </Button>
      <Button variant="ghost" size="sm" @click="emit('cancel')">Cancel</Button>
    </div>
  </div>
</template>
