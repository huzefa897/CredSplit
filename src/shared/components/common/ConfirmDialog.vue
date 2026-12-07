<script setup lang="ts">
import {
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
} from 'reka-ui'

import { buttonVariants } from '@/shared/ui/button'

// Asks before a change that is hard to undo. A bottom sheet on a phone, a centred dialog from md
// up; focus stays inside it and Escape or Cancel closes it. The actions do not close it: the
// parent does, once the change is done (so a slow request shows as busy, not as a vanished question).
const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    description: string
    // Left out when there is nothing to confirm (the only way on is the secondary action).
    confirmLabel?: string
    // A third way out, between Cancel and the confirm, e.g. "Open the existing one".
    secondaryLabel?: string
    destructive?: boolean
    busy?: boolean
  }>(),
  { destructive: false, busy: false },
)

const emit = defineEmits<{ 'update:open': [open: boolean]; confirm: []; secondary: [] }>()

// Escape and a click outside ask to close too; while the change is running they must not
// (the buttons are disabled for the same reason).
function onOpenChange(next: boolean) {
  if (props.busy && !next) return
  emit('update:open', next)
}
</script>

<template>
  <AlertDialogRoot :open="open" @update:open="onOpenChange">
    <AlertDialogPortal>
      <AlertDialogOverlay
        class="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0"
      />
      <AlertDialogContent
        class="glass fixed inset-x-0 bottom-0 z-50 rounded-t-xl border p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-lg data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:w-full md:max-w-md md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl md:pb-5 md:data-[state=open]:slide-in-from-bottom-0"
      >
        <AlertDialogTitle class="text-lg font-semibold">{{ title }}</AlertDialogTitle>
        <AlertDialogDescription class="mt-2 text-sm text-muted-foreground">
          {{ description }}
        </AlertDialogDescription>
        <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <AlertDialogCancel :class="buttonVariants({ variant: 'outline' })" :disabled="busy">
            Cancel
          </AlertDialogCancel>
          <button
            type="button"
            v-if="secondaryLabel"
            :class="buttonVariants({ variant: 'outline' })"
            :disabled="busy"
            @click="emit('secondary')"
          >
            {{ secondaryLabel }}
          </button>
          <button
            type="button"
            v-if="confirmLabel"
            :class="buttonVariants({ variant: destructive ? 'destructive' : 'default' })"
            :disabled="busy"
            @click="emit('confirm')"
          >
            {{ confirmLabel }}
          </button>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>
