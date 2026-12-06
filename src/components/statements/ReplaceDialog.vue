<script setup lang="ts">
import { Button } from '@/components/ui/button'

defineProps<{
  // False when the existing statement is finalised: it can only be opened.
  canReplace: boolean
  busy?: boolean
}>()

const emit = defineEmits<{ replace: []; open: []; cancel: [] }>()
</script>

<template>
  <div class="rounded-xl border p-4" role="alertdialog" aria-label="Statement already exists">
    <p class="text-sm">
      There is already a statement for this account and period.
      <template v-if="canReplace">
        Replacing it <strong>discards its rows, corrections and any assignments</strong>, and keeps
        this new file instead.
      </template>
      <template v-else>It is finalised, so it can't be replaced.</template>
    </p>
    <div class="mt-3 flex flex-wrap gap-2">
      <Button
        v-if="canReplace"
        variant="destructive"
        size="sm"
        :disabled="busy"
        @click="emit('replace')"
      >
        Replace it
      </Button>
      <Button variant="outline" size="sm" @click="emit('open')">Open the existing one</Button>
      <Button variant="ghost" size="sm" @click="emit('cancel')">Cancel</Button>
    </div>
  </div>
</template>
