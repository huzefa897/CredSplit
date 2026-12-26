<script setup lang="ts">
import {
  PhArrowClockwise,
  PhArrowCounterClockwise,
  PhCheckCircle,
  PhKeyboard,
  PhListBullets,
  PhSparkle,
  PhSquaresFour,
  PhTrash,
} from '@phosphor-icons/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AppLayout from '@/shared/layouts/AppLayout.vue'
import { JourneySteps, useStatementsStore } from '@/features/statements'
import BackBar from '@/shared/components/layout/BackBar.vue'
import BottomSheet from '@/shared/components/common/BottomSheet.vue'
import ConfirmDialog from '@/shared/components/common/ConfirmDialog.vue'
import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonLines from '@/shared/components/common/SkeletonLines.vue'
import { Button } from '@/shared/ui/button'
import AssignCard from '@/features/assignments/components/AssignCard.vue'
import AssignRowSheet from '@/features/assignments/components/AssignRowSheet.vue'
import AssignmentList from '@/features/assignments/components/AssignmentList.vue'
import BulkBar from '@/features/assignments/components/BulkBar.vue'
import FilterBar from '@/features/assignments/components/FilterBar.vue'
import CategoryPicker from '@/features/assignments/components/CategoryPicker.vue'
import ProgressBar from '@/features/assignments/components/ProgressBar.vue'
import SavedIndicator from '@/features/assignments/components/SavedIndicator.vue'
import ShareControl from '@/features/assignments/components/ShareControl.vue'
import ShortcutHelp from '@/features/assignments/components/ShortcutHelp.vue'
import { useAssignSession, type Deck } from '@/features/assignments/composables/useAssignSession'
import { useAssignList } from '@/features/assignments/composables/useAssignList'
import { useShortcuts } from '@/features/assignments/composables/useShortcuts'
import type { Allocation } from '@/features/assignments/types/assignment'

const route = useRoute()
const router = useRouter()
const id = computed(() => String(route.params.id))
// Editing a finished statement from its totals, outside the create journey (route `assignment-edit`).
const editMode = computed(() => route.meta.editing === true)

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

// Discarding from the edit view: the statement and its assignments are deleted for good (the
// backend refuses a finalised one), then back to the Statements list.
const statements = useStatementsStore()
const confirmingDiscard = ref(false)
const discarding = ref(false)
const discardError = ref<string | null>(null)
async function discard() {
  discarding.value = true
  discardError.value = null
  try {
    await statements.discard(id.value)
    confirmingDiscard.value = false
    await router.push({ name: 'statements' })
  } catch (err) {
    confirmingDiscard.value = false
    discardError.value = err instanceof Error ? err.message : 'The statement was not discarded.'
  } finally {
    discarding.value = false
  }
}
const categoryOpen = ref(false)
const ownerOpen = ref(false)

// Cards (one transaction in focus) or the list; both read the same store, so switching loses
// nothing: the filters, ticks and place in the deck live here, not in either view.
// Editing opens as the list; the journey opens as cards.
const mode = computed<'cards' | 'list'>(() => {
  const view = route.query.view
  if (view === 'list' || view === 'cards') return view
  return editMode.value ? 'list' : 'cards'
})
const setMode = (view: 'cards' | 'list') => {
  const fallback = editMode.value ? 'list' : 'cards'
  return router.replace({ query: { ...route.query, view: view === fallback ? undefined : view } })
}

const list = useAssignList(computed(() => store.rows))
const cards = computed(() =>
  [...new Set(store.rows.map((r) => r.cardLast4).filter((c): c is string => c !== null))].sort(),
)
const editingId = ref<number | null>(null)
const editing = computed(() => store.rows.find((r) => r.id === editingId.value) ?? null)

// A bulk action waits here for its "this will change N transactions" confirmation (FR7).
type Pending =
  | { kind: 'assign'; allocation: Allocation }
  | { kind: 'category'; categoryId: string | null }
  | { kind: 'skip' }
  | { kind: 'accept' }
const bulkOwnerOpen = ref(false)
const bulkCategoryOpen = ref(false)
const pending = ref<Pending | null>(null)

const count = computed(() => list.selectedIds.value.length)
const plural = (n: number) => `${n} ${n === 1 ? 'transaction' : 'transactions'}`

const pendingTitle = computed(() => {
  const p = pending.value
  if (!p) return ''
  if (p.kind === 'accept') {
    const n = store.progress.suggested
    return `Accept ${n} ${n === 1 ? 'suggestion' : 'suggestions'}?`
  }
  if (p.kind === 'skip') return `Skip ${plural(count.value)}?`
  if (p.kind === 'category') return `Change the category of ${plural(count.value)}?`
  return `Assign ${plural(count.value)}?`
})
const pendingDescription = computed(() => {
  const p = pending.value
  if (!p) return ''
  if (p.kind === 'accept')
    return 'Each goes to the owner its card suggests and then counts as assigned. You can undo this.'
  if (p.kind === 'skip') return 'They are set aside to come back to. You can undo this.'
  if (p.kind === 'category') {
    const name = store.categories.find((c) => c.id === p.categoryId)?.name
    return name
      ? `They will all be put in ${name}. You can undo this.`
      : 'Their category will be cleared. You can undo this.'
  }
  const a = p.allocation
  const who =
    'combined' in a
      ? 'everyone, as Combined (one share each)'
      : 'member' in a
        ? (participants.value.find((x) => x.id === a.member)?.name ?? 'that person')
        : 'the shares you set'
  return `They will all go to ${who}, replacing any owner they have now. You can undo this.`
})

async function confirmPending() {
  const p = pending.value
  const ids = list.selectedIds.value
  pending.value = null
  if (p?.kind === 'accept') {
    await session.acceptAll()
    return
  }
  if (!p || ids.length === 0) return
  if (p.kind === 'assign') await store.assign(ids, p.allocation)
  else if (p.kind === 'category') await store.setCategory(ids, p.categoryId)
  else await store.skip(ids)
  list.clearSelection()
}

function bulkOwner(allocation: Allocation) {
  bulkOwnerOpen.value = false
  pending.value = { kind: 'assign', allocation }
}
function bulkCategory(categoryId: string | null) {
  bulkCategoryOpen.value = false
  pending.value = { kind: 'category', categoryId }
}

const sheetOpen = computed(
  () =>
    helpOpen.value ||
    categoryOpen.value ||
    ownerOpen.value ||
    bulkOwnerOpen.value ||
    bulkCategoryOpen.value ||
    pending.value !== null ||
    editingId.value !== null,
)
const keysOn = computed(() => !sheetOpen.value && !loading.value && !loadError.value)
const inCards = (fn: () => void) => () => mode.value === 'cards' && fn()

useShortcuts(
  {
    member: (i) => mode.value === 'cards' && session.assignToParticipant(i),
    combined: inCards(session.assignCombined),
    skip: inCards(() => (current.value?.status === 'skipped' ? session.unskip() : session.skip())),
    category: inCards(() => current.value && (categoryOpen.value = true)),
    accept: inCards(session.accept),
    undo: () => store.canUndo && void store.undo(),
    redo: () => store.canRedo && void store.redo(),
    previous: inCards(session.previous),
    next: inCards(session.next),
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

function pickOwner(allocation: Parameters<typeof session.assign>[0]) {
  ownerOpen.value = false
  session.assign(allocation)
}

function pickCategory(categoryId: string | null) {
  categoryOpen.value = false
  session.setCategory(categoryId)
}

// Choosing an owner, skipping, bringing back or accepting finishes with the row, so the sheet
// closes; a category does not (it can be set after the owner).
function editDone(change: (ids: number[]) => Promise<unknown>) {
  const rowId = editingId.value
  if (rowId === null) return
  editingId.value = null
  void change([rowId])
}
function editAssign(allocation: Allocation) {
  editDone((ids) => store.assign(ids, allocation))
}

const buttonClass = 'h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs'
</script>

<template>
  <AppLayout>
    <template #bar>
      <BackBar
        :label="editMode ? 'Back to the totals' : 'Back to the statement'"
        @back="router.push({ name: editMode ? 'statement-summary' : 'statement', params: { id } })"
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
          title="Update suggestions"
          aria-label="Update suggestions"
          @click="session.refreshSuggestions()"
        >
          <PhSparkle class="size-5" aria-hidden="true" />
          Suggest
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
        <Button
          v-if="editMode"
          :class="[buttonClass, 'text-destructive hover:text-destructive']"
          variant="ghost"
          title="Discard statement"
          @click="confirmingDiscard = true"
        >
          <PhTrash class="size-5" aria-hidden="true" />
          Discard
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
      <JourneySteps v-if="!editMode" current="assign" />
      <h1 class="sr-only">{{ editMode ? 'Edit assignments' : 'Assign transactions' }}</h1>

      <p v-if="blocked" class="mb-4 rounded-lg border p-4 text-sm" role="alert">
        {{ blocked }}
        <RouterLink class="ml-1 text-primary underline" :to="{ name: 'statement', params: { id } }">
          Open the statement
        </RouterLink>
      </p>

      <!-- One line: which transactions on the left, how to view them on the right; each is a
           single joined control with a clear division, the way the nav is. -->
      <div class="mb-4 flex items-center justify-between gap-2">
        <div
          v-if="mode === 'cards'"
          class="inline-flex overflow-hidden rounded-lg border bg-card"
          role="group"
          aria-label="Which transactions"
        >
          <Button
            v-for="d in DECKS"
            :key="d.id"
            size="sm"
            class="min-h-11 rounded-none border-0 border-l px-3 first:border-l-0 sm:min-h-9"
            :variant="deckKind === d.id ? 'default' : 'ghost'"
            :aria-pressed="deckKind === d.id"
            @click="session.setDeck(d.id)"
          >
            {{ d.label }}
          </Button>
        </div>
        <FilterBar
          v-else
          :filters="list.filters.value"
          :cards="cards"
          :categories="store.activeCategories"
          @change="list.setFilters"
        />
        <div
          class="inline-flex overflow-hidden rounded-lg border bg-card"
          role="group"
          aria-label="View"
        >
          <Button
            size="icon"
            class="min-h-11 min-w-11 rounded-none border-0"
            :variant="mode === 'cards' ? 'default' : 'ghost'"
            :aria-pressed="mode === 'cards'"
            aria-label="Cards"
            title="Cards"
            @click="setMode('cards')"
          >
            <PhSquaresFour class="size-5" aria-hidden="true" />
          </Button>
          <Button
            size="icon"
            class="min-h-11 min-w-11 rounded-none border-0 border-l"
            :variant="mode === 'list' ? 'default' : 'ghost'"
            :aria-pressed="mode === 'list'"
            aria-label="List"
            title="List"
            @click="setMode('list')"
          >
            <PhListBullets class="size-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <ProgressBar class="mb-4" :progress="store.progress">
        <template #status><SavedIndicator :state="store.saveState" /></template>
      </ProgressBar>

      <div
        v-if="
          !editMode && store.progress.total > 0 && store.progress.assigned === store.progress.total
        "
        class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success bg-success-subtle p-3 text-sm"
        data-testid="all-assigned"
      >
        <span class="flex items-center gap-2 font-medium">
          <PhCheckCircle class="size-5 text-success" weight="fill" aria-hidden="true" />
          Every transaction is assigned.
        </span>
        <Button
          size="sm"
          class="bg-success-solid text-success-solid-foreground hover:bg-success-solid/85"
          @click="router.push({ name: 'statement-summary', params: { id } })"
        >
          Complete
        </Button>
      </div>

      <p v-if="discardError" class="mb-4 text-sm text-destructive" role="alert">
        {{ discardError }}
      </p>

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
        <Button size="sm" variant="outline" @click="pending = { kind: 'accept' }"
          >Accept all suggestions</Button
        >
      </div>

      <template v-if="mode === 'list'">
        <BulkBar
          class="sticky top-2 z-10 mb-3 shadow-sm"
          :count="count"
          :matching="list.matchingCount.value"
          @assign="bulkOwnerOpen = true"
          @category="bulkCategoryOpen = true"
          @skip="pending = { kind: 'skip' }"
          @select-all="list.selectAllMatching()"
          @clear="list.clearSelection()"
        />
        <AssignmentList
          :rows="list.shown.value"
          :selected="list.selected.value"
          :participants="participants"
          :categories="store.categories"
          :hidden-count="list.hiddenCount.value"
          @toggle="list.toggle"
          @edit="editingId = $event"
          @show-more="list.showMore()"
        />
      </template>

      <template v-else>
        <AssignCard
          v-if="current"
          :key="current.id"
          :row="current"
          :participants="participants"
          :categories="store.activeCategories"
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
      </template>

      <AssignRowSheet
        :row="editing"
        :participants="participants"
        :categories="store.activeCategories"
        @update:open="editingId = null"
        @assign="editAssign"
        @category="(c) => editingId !== null && store.setCategory([editingId], c)"
        @skip="editDone((ids) => store.skip(ids))"
        @unskip="editDone((ids) => store.unskip(ids))"
        @accept="editDone((ids) => store.acceptSuggestions(ids))"
        @manage="router.push({ name: 'categories' })"
      />
      <BottomSheet v-model:open="bulkOwnerOpen" :title="`Assign ${plural(count)} to`">
        <ShareControl
          :participants="participants"
          :amount-cents="null"
          :current="[]"
          @assign="bulkOwner"
        />
      </BottomSheet>
      <BottomSheet v-model:open="bulkCategoryOpen" :title="`Category for ${plural(count)}`">
        <CategoryPicker
          :categories="store.activeCategories"
          :selected-id="null"
          @select="bulkCategory"
          @manage="router.push({ name: 'categories' })"
        />
      </BottomSheet>
      <ConfirmDialog
        :open="pending !== null"
        :title="pendingTitle"
        :description="pendingDescription"
        confirm-label="Do it"
        @update:open="(o) => !o && (pending = null)"
        @confirm="confirmPending"
      />
      <ConfirmDialog
        :open="confirmingDiscard"
        title="Discard this statement?"
        description="Its rows, assignments, corrections and the kept PDF are deleted for good. The history keeps a line saying it was discarded."
        confirm-label="Discard statement"
        destructive
        :busy="discarding"
        @update:open="(o) => !o && (confirmingDiscard = false)"
        @confirm="discard"
      />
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
