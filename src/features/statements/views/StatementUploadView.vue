<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import BackBar from '@/shared/components/layout/BackBar.vue'
import AccountSwitchConfirm from '@/features/statements/components/AccountSwitchConfirm.vue'
import CsvUploadBox from '@/features/statements/components/CsvUploadBox.vue'
import JourneySteps from '@/features/statements/components/JourneySteps.vue'
import ReplaceDialog from '@/features/statements/components/ReplaceDialog.vue'
import StatementReadingCard from '@/features/statements/components/StatementReadingCard.vue'
import UploadDropzone from '@/features/statements/components/UploadDropzone.vue'
import { Button } from '@/shared/ui/button'
import { useReadingStages } from '@/features/statements/composables/useReadingStages'
import AppLayout from '@/shared/layouts/AppLayout.vue'
import { useCreateStatementStore } from '@/features/statements/stores/createStatement'
import { useMeStore } from '@/features/auth/stores/me'
import { bankById } from '@/shared/utils/banks'
import { createDoneRoute, createGroupRoute, goBack } from '@/features/statements/utils/createFlow'
import { UploadRefused } from '@/features/statements/utils/statementErrors'

const createStore = useCreateStatementStore()
const meStore = useMeStore()
const route = useRoute()
const router = useRouter()

const bank = computed(() => bankById(route.query.bank) ?? bankById('anz'))
const groupId = computed(() => String(route.params.id))

type SendOptions = { replaces?: string; confirmAccount?: boolean }

const busy = ref(false)
const { stage, finish } = useReadingStages(busy)
// The file of the last attempt, so Retry sends it again.
const lastFile = ref<File | null>(null)
const lastOptions = ref<SendOptions>({})
const retryable = ref(true)
const error = ref<string | null>(null)
// The file that was refused with a question: asking again sends the same file with the answer.
const pending = ref<{ file: File; refusal: UploadRefused } | null>(null)

onMounted(() => void meStore.load())
// A read that finishes after the person left this page must not pull them back to a statement.
let left = false
onBeforeUnmount(() => (left = true))

async function send(file: File, options: SendOptions = {}) {
  lastFile.value = file
  lastOptions.value = options
  retryable.value = true
  busy.value = true
  error.value = null
  pending.value = null
  try {
    const read = await createStore.upload(groupId.value, { file, ...options })
    // The people chosen in the group step are saved on a verified statement right away.
    const detail = await createStore.shareWith(read, groupId.value)
    // A fast read still shows every step done before the page moves on.
    await finish()
    if (!left) await router.push(createDoneRoute(detail.id))
  } catch (err) {
    if (err instanceof UploadRefused) {
      // A refusal with a code would come again for the same file: the person needs another one.
      // Without a code the failure was the connection or the server, which can pass.
      retryable.value = err.code === null
      if (err.code === 'same_period' || err.code === 'account_changed') {
        pending.value = { file, refusal: err }
      } else {
        error.value = err.message
        pending.value = err.code === 'duplicate_file' ? { file, refusal: err } : null
      }
    } else {
      error.value = err instanceof Error ? err.message : 'Something went wrong.'
    }
  } finally {
    busy.value = false
  }
}

const openExisting = () => {
  const id = pending.value?.refusal.statementId
  if (id) void router.push({ name: 'statement', params: { id } })
}
</script>

<template>
  <AppLayout>
    <JourneySteps current="files" :bank="bank?.name" />
    <template #bar>
      <BackBar
        label="Back to the group step"
        @back="goBack(router, createGroupRoute(bank?.id ?? 'anz'))"
      />
    </template>
    <h1 class="mb-1 text-2xl font-semibold tracking-tight">Attach the statement</h1>
    <p class="mb-6 text-sm text-muted-foreground">
      Attach this month’s credit card statement. It is read and checked in a few seconds.
    </p>

    <!-- Teleported to the body: the page is animated, and a transformed parent would make a
         fixed overlay cover only the page instead of the whole screen. -->
    <Teleport to="body">
      <div
        v-if="busy"
        class="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-background/70 p-4 backdrop-blur-md"
        data-testid="reading-modal"
      >
        <StatementReadingCard class="w-full max-w-sm" :stage="stage" />
      </div>
    </Teleport>

    <div>
      <ReplaceDialog
        v-if="pending?.refusal.code === 'same_period'"
        class="mb-4"
        :can-replace="pending.refusal.canReplace"
        @replace="send(pending.file, { replaces: pending.refusal.statementId ?? undefined })"
        @open="openExisting"
        @cancel="pending = null"
      />
      <AccountSwitchConfirm
        v-else-if="pending?.refusal.code === 'account_changed'"
        class="mb-4"
        :current="pending.refusal.currentAccount ?? ''"
        :next="pending.refusal.newAccount ?? ''"
        @confirm="send(pending.file, { confirmAccount: true })"
        @cancel="pending = null"
      />
      <div v-else-if="pending?.refusal.code === 'duplicate_file'" class="mb-4">
        <Button variant="outline" size="sm" @click="openExisting"
          >Open the existing statement</Button
        >
      </div>
      <StatementReadingCard
        v-if="error"
        class="mb-4"
        :stage="stage"
        :error="error"
        :retryable="retryable && lastFile !== null"
        @retry="lastFile && send(lastFile, lastOptions)"
      />
      <div class="grid grid-cols-2 gap-3" data-testid="file-boxes">
        <UploadDropzone :busy="busy" @select="(file) => send(file)" />
        <CsvUploadBox />
      </div>
    </div>
  </AppLayout>
</template>
