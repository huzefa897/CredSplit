import { ref, watch } from 'vue'
import { defineStore } from 'pinia'

import { groupService } from '@/services/group.service'
import { statementService } from '@/services/statement.service'
import { useAuthStore } from '@/stores/auth'
import type { Group } from '@/types/group'
import type { StatementDetail, UploadInput } from '@/types/statement'
import { toUploadRefused } from '@/utils/statementErrors'
import { apiErrorMessage } from '@/services/apiError'

type Status = 'idle' | 'loading' | 'ready' | 'error'

// State of the new-statement journey only. It reads the groups it offers and sends the file
// itself; the Groups and Statements screens keep their own stores and are not touched.
export const useCreateStatementStore = defineStore('createStatement', () => {
  const authStore = useAuthStore()
  const groups = ref<Group[]>([])
  const status = ref<Status>('idle')
  const error = ref<string | null>(null)
  let epoch = 0

  async function loadGroups() {
    const mine = epoch
    status.value = 'loading'
    error.value = null
    try {
      const result = await groupService.list(false)
      if (mine !== epoch) return
      groups.value = result
      status.value = 'ready'
    } catch (err) {
      if (mine !== epoch) return
      error.value = apiErrorMessage(err)
      status.value = 'error'
    }
  }

  async function upload(groupId: string, input: UploadInput): Promise<StatementDetail> {
    const mine = epoch
    try {
      const detail = await statementService.upload(groupId, input)
      if (mine !== epoch) throw new Error('You signed out before this upload finished.')
      return detail
    } catch (err) {
      throw toUploadRefused(err)
    }
  }

  function clear() {
    epoch++
    groups.value = []
    status.value = 'idle'
    error.value = null
  }

  watch(
    () => authStore.user?.id ?? null,
    (userId, previousUserId) => {
      if (userId !== previousUserId) clear()
    },
    { flush: 'sync' },
  )

  return { groups, status, error, loadGroups, upload, clear }
})
