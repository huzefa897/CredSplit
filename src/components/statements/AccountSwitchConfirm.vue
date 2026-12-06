<script setup lang="ts">
import { Button } from '@/components/ui/button'

defineProps<{ current: string; next: string; busy?: boolean }>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()
</script>

<template>
  <div class="rounded-lg border p-4" role="alertdialog" aria-label="Different account">
    <p class="text-sm">
      This group uses account <strong>••{{ current }}</strong
      >. Use <strong>••{{ next }}</strong> from now on?
    </p>
    <div class="mt-3 flex gap-2">
      <Button size="sm" :disabled="busy" @click="emit('confirm')">Use ••{{ next }}</Button>
      <Button variant="ghost" size="sm" @click="emit('cancel')">Cancel</Button>
    </div>
  </div>
</template>
