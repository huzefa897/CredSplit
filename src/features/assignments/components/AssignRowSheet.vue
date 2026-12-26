<script setup lang="ts">
import { PhCheck, PhSkipForward } from '@phosphor-icons/vue'

import BottomSheet from '@/shared/components/common/BottomSheet.vue'
import { Button } from '@/shared/ui/button'
import { formatCents } from '@/shared/utils/money'
import CategoryPicker from '@/features/assignments/components/CategoryPicker.vue'
import ShareControl from '@/features/assignments/components/ShareControl.vue'
import type { Allocation, AssignedRow, Category } from '@/features/assignments/types/assignment'

// Change one row from the list: its owner, category and skip. Each choice applies at once.
defineProps<{
  row: AssignedRow | null
  participants: { id: string; name: string }[]
  categories: Category[]
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  assign: [allocation: Allocation]
  category: [categoryId: string | null]
  skip: []
  unskip: []
  accept: []
  manage: []
}>()
</script>

<template>
  <BottomSheet
    :open="row !== null"
    :title="row?.description ?? 'Transaction'"
    :description="row ? formatCents(row.amountCents) : undefined"
    @update:open="emit('update:open', $event)"
  >
    <div v-if="row" class="space-y-4">
      <Button
        v-if="row.status === 'suggested'"
        type="button"
        class="w-full"
        @click="emit('accept')"
      >
        <PhCheck weight="bold" aria-hidden="true" />Accept suggestion
      </Button>
      <section aria-labelledby="owner-heading">
        <h3 id="owner-heading" class="mb-2 text-sm font-medium">Owner</h3>
        <ShareControl
          :participants="participants"
          :amount-cents="row.amountCents"
          :current="row.shares"
          @assign="(a) => emit('assign', a)"
        />
      </section>
      <section aria-label="Category">
        <CategoryPicker
          heading="Category"
          :categories="categories"
          :selected-id="row.categoryId"
          @select="(c) => emit('category', c)"
          @manage="emit('manage')"
        />
      </section>
      <div class="flex justify-end">
        <Button
          v-if="row.status === 'skipped'"
          type="button"
          variant="outline"
          @click="emit('unskip')"
        >
          Bring back
        </Button>
        <Button v-else type="button" variant="outline" @click="emit('skip')">
          <PhSkipForward aria-hidden="true" />Skip
        </Button>
      </div>
    </div>
  </BottomSheet>
</template>
