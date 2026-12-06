<script setup lang="ts">
import { Button } from '@/components/ui/button'

defineProps<{ groupName: string; busy?: boolean }>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()
</script>

<template>
  <div class="rounded-xl border border-destructive/30 bg-destructive/5 p-4" role="alertdialog">
    <p class="text-sm">
      Archive <strong>{{ groupName }}</strong>? It becomes read-only and leaves your active list.
      You can restore it later.
    </p>
    <div class="mt-3 flex gap-2">
      <Button variant="destructive" size="sm" :disabled="busy" @click="emit('confirm')">
        Archive group
      </Button>
      <Button variant="ghost" size="sm" @click="emit('cancel')">Cancel</Button>
    </div>
  </div>
</template>
