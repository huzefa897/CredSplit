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
  <div class="h-full">
    <div
      class="flex h-full min-h-48 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-3 py-6 text-center transition-colors"
      :class="dragging ? 'border-ring bg-accent' : 'glass border-border-strong'"
      data-testid="dropzone"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <PhFilePdf class="size-9 text-primary" weight="duotone" aria-hidden="true" />
      <p class="text-sm font-semibold">Statement PDF</p>
      <p class="text-sm" data-state-text>
        <template v-if="dragging">Release to attach it</template>
        <template v-else-if="busy">Reading…</template>
        <template v-else>
          Drop it here or
          <Button
            type="button"
            variant="link"
            class="h-auto p-0 align-baseline"
            @click="input?.click()"
          >
            choose a file
          </Button>
        </template>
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
