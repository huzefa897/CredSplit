import { ref } from 'vue'
import { defineStore } from 'pinia'

import { createSessionScope } from '@/shared/stores/sessionScope'
import { groupService } from '@/features/groups'
import { statementService } from '@/features/statements/services/statement.service'
import { useAuthStore } from '@/features/auth'
import type { Group, Member } from '@/features/groups'
import type { StatementDetail, UploadInput } from '@/features/statements/types/statement'
import { toUploadRefused } from '@/features/statements/utils/statementErrors'
import { apiErrorMessage } from '@/shared/services/apiError'

type Status = 'idle' | 'loading' | 'ready' | 'error'

// State of the new-statement journey only. It reads the groups it offers and sends the file
// itself; the Groups and Statements screens keep their own stores and are not touched.
export const useCreateStatementStore = defineStore('createStatement', () => {
  const authStore = useAuthStore()
  const groups = ref<Group[]>([])
  const status = ref<Status>('idle')
  const error = ref<string | null>(null)
  // The group being opened in the picker, its members once loaded, and who shares the statement.
  const openGroupId = ref<string | null>(null)
  const members = ref<Member[] | null>(null)
  const membersError = ref<string | null>(null)
  const selectedIds = ref<string[]>([])
  const chosenGroupId = ref<string | null>(null)
  // Answers that arrive after the account changed (or after a newer call) change nothing.
  const scope = createSessionScope(() => authStore.user?.id ?? null, clear)

  async function loadGroups() {
    const live = scope.begin()
    status.value = 'loading'
    error.value = null
    try {
      const result = await groupService.list(false)
      if (!live()) return
      groups.value = result
      status.value = 'ready'
    } catch (err) {
      if (!live()) return
      error.value = apiErrorMessage(err)
      status.value = 'error'
    }
  }

  async function openGroup(groupId: string) {
    if (openGroupId.value === groupId) {
      openGroupId.value = null
      return
    }
    const live = scope.begin()
    openGroupId.value = groupId
    members.value = null
    membersError.value = null
    selectedIds.value = []
    try {
      const detail = await groupService.get(groupId)
      if (!live() || openGroupId.value !== groupId) return
      members.value = detail.members
      selectedIds.value = detail.members.filter((m) => m.isActive).map((m) => m.id)
    } catch (err) {
      if (!live() || openGroupId.value !== groupId) return
      membersError.value = apiErrorMessage(err)
    }
  }

  async function reloadMembers() {
    const id = openGroupId.value
    if (!id) return
    openGroupId.value = null
    await openGroup(id)
  }

  function toggleMember(memberId: string) {
    selectedIds.value = selectedIds.value.includes(memberId)
      ? selectedIds.value.filter((id) => id !== memberId)
      : [...selectedIds.value, memberId]
  }

  // Keeps the people chosen for the group, to save them on the statement once it is read.
  function confirmPeople(): string | null {
    if (!openGroupId.value || selectedIds.value.length === 0) return null
    chosenGroupId.value = openGroupId.value
    return chosenGroupId.value
  }

  // A verified statement takes its people now; one in review is asked on the statement page
  // once it is verified. A failure here is not the upload failing: the page asks again.
  async function shareWith(detail: StatementDetail, groupId: string): Promise<StatementDetail> {
    const chosen = chosenGroupId.value === groupId
    // The choice is used once, so a later upload to the same group never inherits it.
    chosenGroupId.value = null
    if (!chosen || detail.status !== 'verified') return detail
    try {
      return await statementService.setParticipants(detail.id, detail.version, selectedIds.value)
    } catch {
      return detail
    }
  }

  async function upload(groupId: string, input: UploadInput): Promise<StatementDetail> {
    const live = scope.begin()
    let detail: StatementDetail
    try {
      detail = await statementService.upload(groupId, input)
    } catch (err) {
      throw toUploadRefused(err)
    }
    if (!live()) throw new Error('You signed out before this upload finished.')
    return detail
  }

  function clear() {
    scope.invalidate()
    openGroupId.value = null
    members.value = null
    membersError.value = null
    selectedIds.value = []
    chosenGroupId.value = null
    groups.value = []
    status.value = 'idle'
    error.value = null
  }

  return {
    groups,
    status,
    error,
    openGroupId,
    members,
    membersError,
    selectedIds,
    chosenGroupId,
    loadGroups,
    openGroup,
    reloadMembers,
    toggleMember,
    confirmPeople,
    shareWith,
    upload,
    clear,
  }
})
