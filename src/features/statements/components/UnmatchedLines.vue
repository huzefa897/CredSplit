<script setup lang="ts">
import { ref } from 'vue'

import RowEditor, { type RowValues } from '@/features/statements/components/RowEditor.vue'
import { Button } from '@/shared/ui/button'
import type { NewRow, UnmatchedLine } from '@/features/statements/types/statement'
import { suggestFromLine } from '@/features/statements/utils/statementLine'

defineProps<{
  lines: UnmatchedLine[]
  busy?: boolean
  error?: string | null
}>()

const emit = defineEmits<{ add: [row: NewRow] }>()

const openKey = ref<string | null>(null)

const keyOf = (line: UnmatchedLine) => `${line.page}:${line.lineIndex}`

function add(line: UnmatchedLine, values: RowValues) {
  emit('add', { page: line.page, lineIndex: line.lineIndex, ...values })
}

// The parent closes the form once the backend accepted the row.
defineExpose({ close: () => (openKey.value = null) })
</script>

<template>
  <ul class="divide-y rounded-lg border" aria-label="PDF lines no row accounts for">
    <li
      v-for="line in lines"
      :key="keyOf(line)"
      class="space-y-2 px-4 py-3"
      :data-line="keyOf(line)"
    >
      <div class="flex flex-wrap items-center gap-3">
        <code class="min-w-0 flex-1 text-xs break-all">{{ line.text }}</code>
        <span class="text-xs text-muted-foreground">page {{ line.page }}</span>
        <Button
          v-if="openKey !== keyOf(line)"
          size="sm"
          variant="outline"
          :disabled="busy"
          @click="openKey = keyOf(line)"
        >
          Add as row
        </Button>
      </div>
      <RowEditor
        v-if="openKey === keyOf(line)"
        mode="add"
        :initial="{ ...suggestFromLine(line.text), kind: 'purchase' }"
        :source-text="line.text"
        :busy="busy"
        :error="error"
        @save="(values) => add(line, values)"
        @cancel="openKey = null"
      />
    </li>
  </ul>
</template>
