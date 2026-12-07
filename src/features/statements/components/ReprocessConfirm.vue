<script setup lang="ts">
import ConfirmDialog from '@/shared/components/common/ConfirmDialog.vue'

defineProps<{ busy?: boolean }>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()
</script>

<template>
  <ConfirmDialog
    :open="true"
    title="Read the PDF again?"
    description="It is read with the latest parser. Every correction made so far is dropped, and the history says how many."
    confirm-label="Re-read the PDF"
    destructive
    :busy="busy"
    @update:open="(open) => !open && emit('cancel')"
    @confirm="emit('confirm')"
  />
</template>
