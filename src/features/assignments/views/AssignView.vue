<script setup lang="ts">
import { PhArrowClockwise, PhArrowCounterClockwise, PhKeyboard } from '@phosphor-icons/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AppLayout from '@/shared/layouts/AppLayout.vue'
import BackBar from '@/shared/components/layout/BackBar.vue'
import BottomSheet from '@/shared/components/common/BottomSheet.vue'
import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonLines from '@/shared/components/common/SkeletonLines.vue'
import { Button } from '@/shared/ui/button'
import AssignCard from '@/features/assignments/components/AssignCard.vue'
import CategoryPicker from '@/features/assignments/components/CategoryPicker.vue'
import ProgressBar from '@/features/assignments/components/ProgressBar.vue'
import SavedIndicator from '@/features/assignments/components/SavedIndicator.vue'
import ShareControl from '@/features/assignments/components/ShareControl.vue'
import ShortcutHelp from '@/features/assignments/components/ShortcutHelp.vue'
import { useAssignSession, type Deck } from '@/features/assignments/composables/useAssignSession'
import { useShortcuts } from '@/features/assignments/composables/useShortcuts'
import { formatDate } from '@/shared/utils/dates'

const route = useRoute()
const router = useRouter()
const id = computed(() => String(route.params.id))

const session = useAssignSession(id)
const {
  store,
  statement,
  participants,
  blocked,
  loading,
  loadError,
  deckKind,
  deck,
  current,
  index,
  refundOf,
} = session

const helpOpen = ref(false)
const categoryOpen = ref(false)
const ownerOpen = ref(false)

const sheetOpen = computed(() => helpOpen.value || categoryOpen.value || ownerOpen.value)
const keysOn = computed(() => !sheetOpen.value && !loading.value && !loadError.value)

useShortcuts(
  {
    member: session.assignToParticipant,
    combined: session.assignCombined,
    skip: () => (current.value?.status === 'skipped' ? session.unskip() : session.skip()),
    category: () => current.value && (categoryOpen.value = true),
    accept: session.accept,
    undo: () => store.canUndo && void store.undo(),
    redo: () => store.canRedo && void store.redo(),
    previous: session.previous,
    next: session.next,
    help: () => (helpOpen.value = true),
  },
  keysOn,
)

onMounted(session.load)
watch(id, session.load)

const DECKS: { id: Deck; label: string }[] = [
  { id: 'todo', label: 'To do' },
  { id: 'skipped', label: 'Skipped' },
  { id: 'all', label: 'All' },
]

const place = computed(() => `${index.value + 1} of ${deck.value.length}`)

function pickOwner(allocation: Parameters<typeof session.assign>[0]) {
  ownerOpen.value = false
  session.assign(allocation)
}

function pickCategory(categoryId: string | null) {
  categoryOpen.value = false
  session.setCategory(categoryId)
}

const buttonClass = 'h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs'
</script>

<template>
  <AppLayout>
    <template #bar>
      <BackBar
        label="Back to the statement"
        @back="router.push({ name: 'statement', params: { id } })"
      >
        <Button
          :class="buttonClass"
          variant="ghost"
          title="Undo (U)"
          :disabled="!store.canUndo"
          @click="store.undo()"
        >
          <PhArrowCounterClockwise class="size-5" aria-hidden="true" />
          Undo
        </Button>
        <Button
          :class="buttonClass"
          variant="ghost"
          title="Redo (Shift+U)"
          :disabled="!store.canRedo"
          @click="store.redo()"
        >
          <PhArrowClockwise class="size-5" aria-hidden="true" />
          Redo
        </Button>
        <Button
          :class="buttonClass"
          variant="ghost"
          title="Keyboard shortcuts (?)"
          @click="helpOpen = true"
        >
          <PhKeyboard class="size-5" aria-hidden="true" />
          Keys
        </Button>
      </BackBar>
    </template>

    <LoadingRegion v-if="loading" label="Loading transactions">
      <SkeletonLines class="mb-4" />
      <SkeletonLines card />
    </LoadingRegion>

    <div
      v-else-if="loadError"
      class="rounded-lg border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ loadError }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="session.load()">Try again</Button>
    </div>

    <template v-else-if="statement">
      <div class="mb-4">
        <h1 class="text-2xl font-semibold tracking-tight">Assign transactions</h1>
        <p class="text-sm text-muted-foreground">
          {{ formatDate(statement.periodStart) }} to {{ formatDate(statement.periodEnd) }}
        </p>
      </div>

      <p v-if="blocked" class="mb-4 rounded-lg border p-4 text-sm" role="alert">
        {{ blocked }}
        <RouterLink class="ml-1 text-primary underline" :to="{ name: 'statement', params: { id } }">
          Open the statement
        </RouterLink>
      </p>

      <div class="mb-4 flex items-end justify-between gap-3">
        <ProgressBar class="min-w-0 flex-1" :progress="store.progress" />
        <SavedIndicator :state="store.saveState" />
      </div>

      <p v-if="store.notice" class="mb-4 text-sm text-destructive" role="alert">
        {{ store.notice }}
      </p>

      <div
        v-if="store.progress.suggested > 0"
        class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-warning bg-warning-subtle p-3 text-sm"
        data-testid="suggestions-banner"
      >
        <span>
          {{ store.progress.suggested }}
          {{ store.progress.suggested === 1 ? 'transaction is' : 'transactions are' }} suggested
          from card defaults. They count once you accept them.
        </span>
        <Button size="sm" variant="outline" @click="session.acceptAll()"
          >Accept all suggestions</Button
        >
      </div>

      <div class="mb-4 flex gap-1" role="group" aria-label="Which transactions">
        <Button
          v-for="d in DECKS"
          :key="d.id"
          size="sm"
          :variant="deckKind === d.id ? 'default' : 'outline'"
          :aria-pressed="deckKind === d.id"
          @click="session.setDeck(d.id)"
        >
          {{ d.label }}
        </Button>
      </div>

      <AssignCard
        v-if="current"
        :key="current.id"
        :row="current"
        :participants="participants"
        :categories="store.activeCategories"
        :place="place"
        :refund-of="refundOf"
        :has-previous="index > 0"
        :has-next="index < deck.length - 1"
        @assign="(a, c) => session.assign(a, c)"
        @skip="session.skip()"
        @unskip="session.unskip()"
        @accept="session.accept()"
        @choose-owner="ownerOpen = true"
        @choose-category="categoryOpen = true"
        @previous="session.previous()"
        @next="session.next()"
      />
      <div v-else class="glass rounded-xl border p-6 text-center" data-testid="deck-empty">
        <p class="font-medium">
          {{
            deckKind === 'todo'
              ? 'Nothing left to assign here.'
              : deckKind === 'skipped'
                ? 'No skipped transactions.'
                : 'No transactions.'
          }}
        </p>
        <p class="mt-1 text-sm text-muted-foreground">
          {{ store.progress.assigned }} of {{ store.progress.total }} assigned.
        </p>
      </div>

      <BottomSheet v-model:open="ownerOpen" title="Assign to">
        <ShareControl
          v-if="current"
          :participants="participants"
          :amount-cents="current.amountCents"
          :current="current.shares"
          @assign="pickOwner"
        />
      </BottomSheet>
      <BottomSheet v-model:open="categoryOpen" title="Category">
        <CategoryPicker
          :categories="store.activeCategories"
          :selected-id="current?.categoryId ?? null"
          @select="pickCategory"
          @manage="router.push({ name: 'categories' })"
        />
      </BottomSheet>
      <ShortcutHelp v-model:open="helpOpen" />
    </template>
  </AppLayout>
</template>
