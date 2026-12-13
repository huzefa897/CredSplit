<script setup lang="ts">
import {
  PhArrowRight,
  PhArrowsClockwise,
  PhCaretDown,
  PhFilePdf,
  PhMagnifyingGlass,
  PhTrash,
  PhUsers,
} from '@phosphor-icons/vue'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import JourneySteps from '@/features/statements/components/JourneySteps.vue'
import BottomSheet from '@/shared/components/common/BottomSheet.vue'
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
import ParticipantResolutionDialog from '@/features/statements/components/ParticipantResolutionDialog.vue'
import StatementStatusTag from '@/features/statements/components/StatementStatusTag.vue'
import StatementSummary from '@/features/statements/components/StatementSummary.vue'
import UnmatchedLines from '@/features/statements/components/UnmatchedLines.vue'
import { Button } from '@/shared/ui/button'
import AppLayout from '@/shared/layouts/AppLayout.vue'
import { useStatementReview } from '@/features/statements/composables/useStatementReview'
import { formatDate } from '@/shared/utils/dates'
import { formatCents } from '@/shared/utils/money'

const route = useRoute()
const router = useRouter()

const id = computed(() => String(route.params.id))
const peopleNames = computed(() =>
  members.value
    .filter((m) => statement.value?.participantIds.includes(m.id))
    .map((m) => m.name)
    .join(', '),
)
const rowTable = ref<InstanceType<typeof RowTable> | null>(null)
const unmatched = ref<InstanceType<typeof UnmatchedLines> | null>(null)

const {
  store,
  statement,
  inReview,
  isVerified,
  members,
  newCards,
  pdfError,
  busy,
  actionError,
  formError,
  confirmingDiscard,
  confirmingReprocess,
  query,
  PAGE,
  limit,
  shownRows,
  visibleRows,
  hiddenCount,
  kindRows,
  missingTotals,
  failedCount,
  editRow,
  removeRow,
  addRow,
  confirmKinds,
  changeKind,
  saveTotals,
  saveParticipants,
  resolveShares,
  changingPeople,
  resolving,
  saveCard,
  viewPdf,
  reprocess,
  discard,
} = useStatementReview(id, {
  closeRowTable: () => rowTable.value?.close(),
  closeUnmatched: () => unmatched.value?.close(),
  onDiscarded: (groupId) => router.push({ name: 'group', params: { id: groupId } }),
})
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
        <template v-if="isVerified && statement.participantIds.length">
          <Button
            class="h-auto min-h-12 flex-1 flex-col gap-0.5 px-1 py-1.5 text-xs"
            variant="ghost"
            title="Change people"
            aria-label="Change people"
            :disabled="busy"
            @click="changingPeople = true"
          >
            <PhUsers class="size-5" aria-hidden="true" />
            People
          </Button>
          <Button class="min-h-12 flex-1" as-child>
            <RouterLink
              :to="{ name: 'assign', params: { id: statement.id } }"
              title="Assign transactions"
              aria-label="Assign transactions"
              data-testid="assign-link"
            >
              Assign<PhArrowRight aria-hidden="true" />
            </RouterLink>
          </Button>
        </template>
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
      <!-- A write went through but its rows could not be read again: the table may be out of date. -->
      <p v-if="store.currentError" class="mb-4 text-sm text-destructive" role="alert">
        {{ store.currentError }}
      </p>

      <DiscardDialog
        v-if="confirmingDiscard"
        :busy="busy"
        @confirm="discard"
        @cancel="confirmingDiscard = false"
      />

      <ReprocessConfirm
        v-if="confirmingReprocess"
        :busy="busy"
        @confirm="reprocess"
        @cancel="confirmingReprocess = false"
      />

      <JourneySteps
        v-if="isVerified && !statement.assignmentComplete"
        :current="statement.participantIds.length ? 'assign' : 'members'"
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
            :error="resolving ? null : formError"
            @save="(ids) => saveParticipants(ids)"
          />
        </section>
        <section v-else class="mb-6" aria-labelledby="people-heading">
          <h2 id="people-heading" class="mb-1 font-semibold">People</h2>
          <p class="text-sm text-muted-foreground" data-testid="people">
            {{ peopleNames }}
          </p>
        </section>
        <BottomSheet
          v-if="statement.participantIds.length"
          v-model:open="changingPeople"
          title="People"
        >
          <ParticipantPicker
            :members="members"
            :selected-ids="statement.participantIds"
            :busy="busy"
            :error="resolving ? null : formError"
            @save="(ids) => saveParticipants(ids)"
          />
        </BottomSheet>
        <ParticipantResolutionDialog
          v-if="resolving"
          :open="true"
          :holders="
            resolving.holders.map((h) => ({
              ...h,
              name: members.find((m) => m.id === h.memberId)?.name ?? 'Someone who left',
            }))
          "
          :remaining="members.filter((m) => resolving?.ids.includes(m.id))"
          :busy="busy"
          :error="formError"
          @resolve="resolveShares"
          @cancel="resolving = null"
        />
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
