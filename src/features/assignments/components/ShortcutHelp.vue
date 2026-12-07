<script setup lang="ts">
import BottomSheet from '@/shared/components/common/BottomSheet.vue'

// Every keyboard shortcut, and the swipes. Opened with ?.
defineProps<{ open: boolean }>()
defineEmits<{ 'update:open': [open: boolean] }>()

const KEYS: [string, string][] = [
  ['1 – 9', 'Assign to that person alone (in the order they are listed)'],
  ['G', 'Assign to everyone: Combined, one share each'],
  ['A', 'Accept the suggestion'],
  ['S', 'Skip (or bring a skipped one back)'],
  ['C', 'Choose a category'],
  ['U', 'Undo the last change'],
  ['Shift + U', 'Redo'],
  ['← →', 'Previous and next transaction'],
  ['?', 'This help'],
]
</script>

<template>
  <BottomSheet
    :open="open"
    title="Keyboard shortcuts"
    description="Shortcuts are off while you type in a field."
    @update:open="$emit('update:open', $event)"
  >
    <dl class="space-y-2 text-sm">
      <div v-for="[key, what] in KEYS" :key="key" class="flex gap-3">
        <dt class="w-20 shrink-0">
          <kbd class="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">{{ key }}</kbd>
        </dt>
        <dd>{{ what }}</dd>
      </div>
    </dl>
    <p class="mt-4 text-sm text-muted-foreground">
      On a touch screen: swipe a card left to skip it, right to accept its suggestion or choose an
      owner. Every swipe is also a button.
    </p>
  </BottomSheet>
</template>
