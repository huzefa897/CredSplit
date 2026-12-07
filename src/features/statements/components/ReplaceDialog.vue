<script setup lang="ts">
import { computed } from 'vue'

import ConfirmDialog from '@/shared/components/common/ConfirmDialog.vue'

const props = defineProps<{
  // False when the existing statement is finalised: it can only be opened.
  canReplace: boolean
  busy?: boolean
}>()

const emit = defineEmits<{ replace: []; open: []; cancel: [] }>()

const description = computed(() =>
  props.canReplace
    ? 'There is already a statement for this account and period. Replacing it discards its rows, corrections and any assignments, and keeps this new file instead.'
    : "There is already a statement for this account and period. It is finalised, so it can't be replaced.",
)
</script>

<template>
  <ConfirmDialog
    :open="true"
    title="Statement already exists"
    :description="description"
    :confirm-label="canReplace ? 'Replace it' : undefined"
    secondary-label="Open the existing one"
    destructive
    :busy="busy"
    @update:open="(open) => !open && emit('cancel')"
    @confirm="emit('replace')"
    @secondary="emit('open')"
  />
</template>
