<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import LoadingRegion from '@/components/common/LoadingRegion.vue'
import SkeletonLines from '@/components/common/SkeletonLines.vue'
import AccountSwitchConfirm from '@/components/statements/AccountSwitchConfirm.vue'
import ReplaceDialog from '@/components/statements/ReplaceDialog.vue'
import UploadDropzone from '@/components/statements/UploadDropzone.vue'
import { Button } from '@/components/ui/button'
import { useLogout } from '@/composables/useLogout'
import AppLayout from '@/layouts/AppLayout.vue'
import { UploadRefused, useStatementsStore } from '@/stores/statements'
import { useMeStore } from '@/stores/me'

const statementsStore = useStatementsStore()
const meStore = useMeStore()
const route = useRoute()
const router = useRouter()
const logout = useLogout()

const personLabel = computed(() => meStore.me?.name || meStore.me?.email || '')
const groupId = computed(() => String(route.params.id))

const busy = ref(false)
const error = ref<string | null>(null)
// The file that was refused with a question: asking again sends the same file with the answer.
const pending = ref<{ file: File; refusal: UploadRefused } | null>(null)

onMounted(() => void meStore.load())

async function send(file: File, options: { replaces?: string; confirmAccount?: boolean } = {}) {
  busy.value = true
  error.value = null
  pending.value = null
  try {
    const detail = await statementsStore.upload(groupId.value, { file, ...options })
    await router.push({ name: 'statement', params: { id: detail.id } })
  } catch (err) {
    if (err instanceof UploadRefused) {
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
  <AppLayout :person-label="personLabel" @logout="logout">
    <Button
      class="mb-4"
      variant="ghost"
      size="sm"
      @click="router.push({ name: 'group', params: { id: groupId } })"
    >
      Back to group
    </Button>
    <h1 class="mb-1 text-2xl font-bold tracking-tight">Upload a statement</h1>
    <p class="mb-6 text-sm text-muted-foreground">
      Upload this month’s credit card statement as a PDF. It is read and checked in a few seconds.
    </p>

    <LoadingRegion v-if="busy" label="Reading your statement…">
      <SkeletonLines :lines="5" card heading />
    </LoadingRegion>

    <template v-else>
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
      <UploadDropzone :error="error" @select="(file) => send(file)" />
    </template>
  </AppLayout>
</template>
