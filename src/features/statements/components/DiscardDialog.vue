<script setup lang="ts">
import ConfirmDialog from '@/shared/components/common/ConfirmDialog.vue'

defineProps<{ busy?: boolean }>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()
</script>

<template>
  <ConfirmDialog
    :open="true"
    title="Discard this statement?"
    description="Its rows, corrections and the kept PDF are deleted for good. The history keeps a line saying it was discarded."
    confirm-label="Discard statement"
    destructive
    :busy="busy"
    @update:open="(open) => !open && emit('cancel')"
    @confirm="emit('confirm')"
  />
</template>
