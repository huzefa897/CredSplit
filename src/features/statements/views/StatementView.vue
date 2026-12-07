<script setup lang="ts">
import {
  PhArrowsClockwise,
  PhCaretDown,
  PhFilePdf,
  PhMagnifyingGlass,
  PhTrash,
} from '@phosphor-icons/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import BackBar from '@/shared/components/layout/BackBar.vue'
import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonLines from '@/shared/components/common/SkeletonLines.vue'
import SkeletonRows from '@/shared/components/common/SkeletonRows.vue'
import CheckList from '@/features/statements/components/CheckList.vue'
import DeclaredTotalsForm from '@/features/statements/components/DeclaredTotalsForm.vue'
import DiscardDialog from '@/features/statements/components/DiscardDialog.vue'
import KindReview from '@/features/statements/components/KindReview.vue'
import RowTable from '@/features/statements/components/RowTable.vue'
import CorrectionLog from '@/features/statements/components/CorrectionLog.vue'
import NewCardsPrompt from '@/features/statements/components/NewCardsPrompt.vue'
import ReprocessConfirm from '@/features/statements/components/ReprocessConfirm.vue'
import ParticipantPicker from '@/features/statements/components/ParticipantPicker.vue'
import StatementStatusTag from '@/features/statements/components/StatementStatusTag.vue'
import StatementSummary from '@/features/statements/components/StatementSummary.vue'
import UnmatchedLines from '@/features/statements/components/UnmatchedLines.vue'
import { Button } from '@/shared/ui/button'
import { useAutoRetry } from '@/shared/composables/useAutoRetry'
import AppLayout from '@/shared/layouts/AppLayout.vue'
import { useGroupsStore } from '@/features/groups/stores/groups'
import { useMeStore } from '@/features/auth/stores/me'
import { useStatementsStore } from '@/features/statements/stores/statements'
import type { CardDefault } from '@/features/groups/types/group'
import type { NewRow, RowChanges, TransactionKind } from '@/features/statements/types/statement'
import { formatDate } from '@/shared/utils/dates'
import { formatCents } from '@/shared/utils/money'

const store = useStatementsStore()
const groupsStore = useGroupsStore()
const meStore = useMeStore()
const route = useRoute()
const router = useRouter()

const id = computed(() => String(route.params.id))
const statement = computed(() => (store.current?.id === id.value ? store.current : null))
const inReview = computed(() => statement.value?.status === 'in_review')
const isVerified = computed(
  () => !!statement.value && !inReview.value && statement.value.status !== 'finalised',
)
const members = computed(() => groupsStore.current?.members ?? [])
const newCards = computed(() => groupsStore.cards.filter((c) => !c.confirmed))
const pdfError = ref<string | null>(null)

const busy = ref(false)
// Errors of writes made in a form show in that form (which keeps what was typed); the rest at the top.
const actionError = ref<string | null>(null)
const formError = ref<string | null>(null)
const confirmingDiscard = ref(false)
const confirmingReprocess = ref(false)
const rowTable = ref<InstanceType<typeof RowTable> | null>(null)
const unmatched = ref<InstanceType<typeof UnmatchedLines> | null>(null)

useAutoRetry(
  () => store.currentStatus,
  () => void store.loadStatement(id.value),
)

onMounted(() => {
  void meStore.load()
  void store.loadStatement(id.value)
})

watch(
  () => statement.value?.groupId,
  (groupId) => {
    if (!groupId) return
    if (groupsStore.current?.id !== groupId) void groupsStore.loadGroup(groupId)
    void groupsStore.loadCards(groupId)
  },
  { immediate: true },
)

watch(id, (next) => {
  actionError.value = null
  formError.value = null
  confirmingReprocess.value = false
  confirmingDiscard.value = false
  void store.loadStatement(next)
})

// A long statement is searched by description, kind or amount; the table shows what matches.
const query = ref('')
const shownRows = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return store.rows
  return store.rows.filter(
    (r) =>
      r.description.toLowerCase().includes(q) ||
      r.kind.includes(q) ||
      formatCents(r.amountCents).toLowerCase().includes(q),
  )
})

// A long statement shows its first rows and the person opens more. In review every row stays
// shown, so a failed one is never behind a button.
const PAGE = 15
const limit = ref(PAGE)
const visibleRows = computed(() =>
  inReview.value ? shownRows.value : shownRows.value.slice(0, limit.value),
)
const hiddenCount = computed(() => shownRows.value.length - visibleRows.value.length)
watch(query, () => (limit.value = PAGE))

const kindRows = computed(() =>
  store.rows.filter((r) => statement.value?.kindReviewRowIds.includes(r.id)),
)

// Totals the parser couldn't read are typed in, but only while the check that needs them fails.
const missingTotals = computed(() => {
  const check = statement.value?.checks.find((c) => c.name === 'declared_totals')
  if (!check || check.passed) return []
  return ['debits', 'interest', 'credits'].filter((k) => !(k in statement.value!.declaredTotals))
})

const failedCount = computed(() => statement.value?.checks.filter((c) => !c.passed).length ?? 0)

async function run(action: () => Promise<void>, inForm = false) {
  busy.value = true
  actionError.value = null
  formError.value = null
  try {
    await action()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Something went wrong.'
    if (inForm) formError.value = message
    else actionError.value = message
  } finally {
    busy.value = false
  }
}

const editRow = (rowId: number, changes: RowChanges) =>
  run(async () => {
    await store.editRow(id.value, rowId, changes)
    rowTable.value?.close()
  }, true)
const removeRow = (rowId: number) =>
  run(async () => {
    await store.removeRow(id.value, rowId)
    rowTable.value?.close()
  }, true)
const addRow = (row: NewRow) =>
  run(async () => {
    await store.addRow(id.value, row)
    unmatched.value?.close()
  }, true)
const confirmKinds = (rowIds: number[]) =>
  run(() => store.confirmKinds(id.value, rowIds).then(() => {}))
const changeKind = (rowId: number, kind: TransactionKind) =>
  run(() => store.editRow(id.value, rowId, { kind }).then(() => {}))
const saveTotals = (totals: Record<string, number>) =>
  run(() => store.setDeclaredTotals(id.value, totals).then(() => {}))
const saveParticipants = (ids: string[]) =>
  run(() => store.setParticipants(id.value, ids).then(() => {}), true)
const saveCard = (
  cardId: string,
  value: { default: CardDefault; defaultMemberId: string | null },
) => run(() => groupsStore.updateCard(statement.value!.groupId, cardId, value).then(() => {}), true)

// The PDF is fetched with the person's sign-in and shown from a temporary object URL: it is never a public link.
async function viewPdf() {
  pdfError.value = null
  // Opened now, while the click still counts: a window opened after the fetch is blocked as a popup.
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  try {
    const blob = await store.fetchPdf(id.value)
    const url = URL.createObjectURL(blob)
    if (tab) {
      tab.location.href = url
    } else {
      const link = document.createElement('a')
      link.href = url
      link.download = 'statement.pdf'
      link.click()
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (err) {
    tab?.close()
    pdfError.value = err instanceof Error ? err.message : 'The PDF could not be opened.'
  }
}
const reprocess = () =>
  run(async () => {
    try {
      await store.reprocess(id.value)
    } finally {
      confirmingReprocess.value = false
    }
  })

function discard() {
  const groupId = statement.value!.groupId
  return run(async () => {
    try {
      await store.discard(id.value, groupId)
    } finally {
      confirmingDiscard.value = false
    }
    await router.push({ name: 'group', params: { id: groupId } })
  })
}
</script>

<template>
  <AppLayout>
    <!-- The actions stay pinned where the nav is, so they never need a scroll to the bottom. -->
    <template v-if="statement" #bar>
      <BackBar label="Back to your statements" @back="router.push({ name: 'statements' })">
        <Button
          class="h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs"
          variant="ghost"
          title="View the PDF"
          @click="viewPdf"
        >
          <PhFilePdf class="size-5" aria-hidden="true" />
          View PDF
        </Button>
        <Button
          v-if="inReview"
          class="h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs"
          variant="ghost"
          title="Re-read with latest parser"
          :disabled="busy"
          @click="confirmingReprocess = true"
        >
          <PhArrowsClockwise class="size-5" aria-hidden="true" />
          Re-read
        </Button>
        <Button
          v-if="statement.status !== 'finalised'"
          class="h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs text-destructive hover:text-destructive"
          variant="ghost"
          title="Discard statement"
          :disabled="busy"
          @click="confirmingDiscard = true"
        >
          <PhTrash class="size-5" aria-hidden="true" />
          Discard
        </Button>
      </BackBar>
    </template>

    <div
      v-if="store.currentStatus === 'error'"
      class="rounded-lg border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ store.currentError }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="store.loadStatement(id)">
        Try again
      </Button>
    </div>

    <template v-else-if="statement">
      <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <h1 class="text-2xl font-semibold tracking-tight">
            Statement
            <span v-if="statement.accountLast4">••{{ statement.accountLast4 }}</span>
          </h1>
          <p class="text-sm text-muted-foreground">
            {{ formatDate(statement.periodStart) }} to {{ formatDate(statement.periodEnd) }} ·
            {{ statement.rowCount }} transactions
          </p>
        </div>
        <StatementStatusTag :status="statement.status" data-testid="status" />
      </div>

      <p
        v-for="warning in statement.warnings"
        :key="warning.statementId"
        class="mb-3 text-sm text-muted-foreground"
        data-testid="warning"
      >
        This period overlaps another statement’s ({{ formatDate(warning.periodStart) }} to
        {{ formatDate(warning.periodEnd) }}).
      </p>

      <p v-if="actionError" class="mb-4 text-sm text-destructive" role="alert">{{ actionError }}</p>

      <DiscardDialog
        v-if="confirmingDiscard"
        class="mb-6"
        :busy="busy"
        @confirm="discard"
        @cancel="confirmingDiscard = false"
      />

      <ReprocessConfirm
        v-if="confirmingReprocess"
        class="mb-6"
        :busy="busy"
        @confirm="reprocess"
        @cancel="confirmingReprocess = false"
      />

      <section v-if="isVerified" class="mb-6" aria-labelledby="summary-heading">
        <h2 id="summary-heading" class="mb-3 font-semibold">Summary</h2>
        <StatementSummary :rows="store.rows" />
      </section>

      <!-- Verified means every check passed, so the checks are shown only while some fail. -->
      <section
        v-if="inReview"
        class="mb-6 glass rounded-lg border p-4 sm:p-6"
        aria-labelledby="checks-heading"
      >
        <h2 id="checks-heading" class="mb-3 font-semibold">
          {{ failedCount }} of {{ statement.checks.length }} checks failed
        </h2>
        <p class="mb-3 text-sm text-muted-foreground">
          A statement is verified only when every check passes. Correct the rows below so they agree
          with the PDF; the checks run again after every change.
        </p>
        <CheckList :checks="statement.checks" />
      </section>

      <template v-if="inReview">
        <DeclaredTotalsForm
          v-if="missingTotals.length"
          class="mb-6"
          :missing="missingTotals"
          :busy="busy"
          @save="saveTotals"
        />

        <section v-if="kindRows.length" class="mb-6" aria-labelledby="kinds-heading">
          <h2 id="kinds-heading" class="mb-1 font-semibold">Confirm these kinds</h2>
          <p class="mb-3 text-sm text-muted-foreground">
            The kind of these credits couldn’t be told from the description. It matters later, for
            refunds and payments.
          </p>
          <KindReview :rows="kindRows" :busy="busy" @confirm="confirmKinds" @change="changeKind" />
        </section>

        <section
          v-if="statement.unmatchedLines.length"
          class="mb-6"
          aria-labelledby="lines-heading"
        >
          <h2 id="lines-heading" class="mb-1 font-semibold">Lines in the PDF with no row</h2>
          <p class="mb-3 text-sm text-muted-foreground">
            Add each as a row, checked against the PDF’s own text.
          </p>
          <UnmatchedLines
            ref="unmatched"
            :lines="statement.unmatchedLines"
            :busy="busy"
            :error="formError"
            @add="addRow"
          />
        </section>
      </template>

      <template v-if="isVerified">
        <section
          v-if="!statement.participantIds.length"
          class="mb-6"
          aria-labelledby="people-heading"
        >
          <h2 id="people-heading" class="mb-3 font-semibold">People</h2>
          <ParticipantPicker
            v-if="members.length"
            :key="statement.version"
            :members="members"
            :selected-ids="statement.participantIds"
            :busy="busy"
            :error="formError"
            @save="saveParticipants"
          />
        </section>
        <section v-if="newCards.length" class="mb-6" aria-labelledby="cards-heading">
          <h2 id="cards-heading" class="mb-1 font-semibold">New cards</h2>
          <p class="mb-3 text-sm text-muted-foreground">
            Say what each card is usually for. It only suggests; you confirm each purchase later.
          </p>
          <NewCardsPrompt
            :cards="newCards"
            :members="members"
            :busy="busy"
            :error="formError"
            @save="saveCard"
          />
        </section>
      </template>

      <section aria-labelledby="rows-heading">
        <div class="mb-3 flex items-baseline justify-between gap-3">
          <h2 id="rows-heading" class="font-semibold">Transactions</h2>
          <p class="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {{ query.trim() ? `${shownRows.length} of ${store.rows.length}` : store.rows.length }}
          </p>
        </div>
        <div class="border-run mb-3">
          <PhMagnifyingGlass
            class="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            v-model="query"
            type="search"
            class="field w-full bg-card pl-9"
            placeholder="Search transactions"
            aria-label="Search transactions"
          />
        </div>
        <p
          v-if="query.trim() && !shownRows.length"
          class="glass rounded-lg border p-4 text-sm text-muted-foreground"
        >
          No transactions match “{{ query.trim() }}”.
        </p>
        <div class="relative">
          <RowTable
            v-show="shownRows.length"
            ref="rowTable"
            :rows="visibleRows"
            :checks="statement.checks"
            :editable="inReview"
            :busy="busy"
            :error="formError"
            @edit="editRow"
            @remove="removeRow"
          />
          <!-- The rest is behind a blurred fade with a small arrow: opening it shows the next rows. -->
          <div
            v-if="hiddenCount > 0"
            class="absolute inset-x-0 bottom-0 flex h-28 items-end justify-center rounded-b-lg"
            data-testid="show-more"
          >
            <div
              class="pointer-events-none absolute inset-0 rounded-b-lg bg-gradient-to-t from-background via-background/70 to-transparent backdrop-blur-sm [mask-image:linear-gradient(to_top,black_45%,transparent)]"
              aria-hidden="true"
            />
            <button
              type="button"
              class="relative mb-2 flex min-h-11 flex-col items-center gap-0.5 rounded-full px-4 text-[11px] font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              @click="limit += PAGE"
            >
              <PhCaretDown
                class="size-5 animate-bounce motion-reduce:animate-none"
                weight="bold"
                aria-hidden="true"
              />
              Show more · {{ hiddenCount }} left
            </button>
          </div>
        </div>
        <p class="mt-2 text-xs text-muted-foreground tabular-nums">
          Opening {{ formatCents(statement.openingBalanceCents) }} · closing
          {{ formatCents(statement.closingBalanceCents) }}
        </p>
      </section>

      <section v-if="statement.corrections.length" class="mt-6" aria-labelledby="log-heading">
        <h2 id="log-heading" class="mb-3 font-semibold">Corrections</h2>
        <CorrectionLog :corrections="statement.corrections" />
      </section>

      <p v-if="pdfError" class="mt-2 text-sm text-destructive" role="alert">{{ pdfError }}</p>
      <p v-if="inReview" class="mt-2 text-xs text-muted-foreground">
        Re-reading starts again from the kept PDF and drops the corrections made so far.
      </p>
    </template>

    <LoadingRegion v-else label="Loading the statement…">
      <SkeletonLines :lines="1" heading />
      <div class="mt-6 space-y-6">
        <SkeletonLines :lines="5" card />
        <SkeletonRows :rows="6" bordered />
      </div>
    </LoadingRegion>
  </AppLayout>
</template>
