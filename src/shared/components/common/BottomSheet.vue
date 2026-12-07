<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { PhX } from '@phosphor-icons/vue'

// A picker or a short form: a bottom sheet on a phone, a centred dialog from md up. Focus stays
// inside it; Escape or the close button shuts it.
defineProps<{ open: boolean; title: string; description?: string }>()
defineEmits<{ 'update:open': [open: boolean] }>()
</script>

<template>
  <DialogRoot :open="open" @update:open="$emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay
        class="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0"
      />
      <DialogContent
        class="glass fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-x-hidden overflow-y-auto rounded-t-xl border p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-lg data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:w-full md:max-w-md md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl md:pb-5 md:data-[state=open]:slide-in-from-bottom-0"
      >
        <div class="flex items-start justify-between gap-3">
          <DialogTitle class="text-lg font-semibold">{{ title }}</DialogTitle>
          <DialogClose
            class="-mt-1 -mr-2 inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted"
            aria-label="Close"
          >
            <PhX class="size-5" aria-hidden="true" />
          </DialogClose>
        </div>
        <DialogDescription v-if="description" class="mt-1 text-sm text-muted-foreground">
          {{ description }}
        </DialogDescription>
        <DialogDescription v-else class="sr-only">{{ title }}</DialogDescription>
        <div class="mt-4"><slot /></div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
