<script setup lang="ts">
import { ref } from 'vue'
import { PhFilePdf } from '@phosphor-icons/vue'

import { Button } from '@/components/ui/button'

defineProps<{
  busy?: boolean
  // Why the last file was refused, in words.
  error?: string | null
}>()

const emit = defineEmits<{ select: [file: File] }>()

const input = ref<HTMLInputElement | null>(null)
const dragging = ref(false)

// Whatever the file is called, the backend decides by its content what it really is.
function choose(files: FileList | null | undefined) {
  const file = files?.[0]
  if (file) emit('select', file)
}

function onChange(event: Event) {
  const target = event.target as HTMLInputElement
  choose(target.files)
  target.value = '' // the same file can be chosen again after a refusal
}

function onDrop(event: DragEvent) {
  dragging.value = false
  choose(event.dataTransfer?.files)
}
</script>

<template>
  <div>
    <div
      class="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors"
      :class="dragging ? 'border-ring bg-muted/50' : 'border-border'"
      data-testid="dropzone"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <PhFilePdf class="size-9 text-muted-foreground" weight="duotone" />
      <p class="text-sm">
        Drop a statement PDF here, or
        <Button
          type="button"
          variant="link"
          class="h-auto p-0 align-baseline"
          :disabled="busy"
          @click="input?.click()"
        >
          choose a file
        </Button>
      </p>
      <p class="text-xs text-muted-foreground">PDF only, up to 10 MB and 30 pages.</p>
      <input
        ref="input"
        type="file"
        accept="application/pdf,.pdf"
        class="sr-only"
        aria-label="Statement PDF"
        :disabled="busy"
        @change="onChange"
      />
    </div>
    <p v-if="error" class="mt-3 text-sm text-destructive" role="alert">{{ error }}</p>
  </div>
</template>
