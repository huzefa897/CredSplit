<script setup lang="ts">
import ConfirmDialog from '@/shared/components/common/ConfirmDialog.vue'

defineProps<{ current: string; next: string; busy?: boolean }>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()
</script>

<template>
  <ConfirmDialog
    :open="true"
    title="Use a different account?"
    :description="`This group uses account ••${current}. Use ••${next} from now on?`"
    :confirm-label="`Use ••${next}`"
    :busy="busy"
    @update:open="(open) => !open && emit('cancel')"
    @confirm="emit('confirm')"
  />
</template>
