import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'

import { isRetryableError } from '@/shared/services/apiError'
import { groupService } from '@/features/groups/services/group.service'
import { statementService } from '@/features/statements/services/statement.service'
import { useAuthStore } from '@/features/auth/stores/auth'
import { statementErrorMessage, type LoadStatus } from '@/features/statements/stores/statements'
import type { Group } from '@/features/groups/types/group'
import type { Statement } from '@/features/statements/types/statement'

export interface StatementEntry {
  statement: Statement
  groupName: string
}

// Every statement across the person's active groups, for Home and the Statements tab. The API
// has no cross-group list, so this reads each group's list and puts them together; it is read-only
// (writes go through the statements store on the statement's own screen).
export const useOverviewStore = defineStore('overview', () => {
  const authStore = useAuthStore()

  const groups = ref<Group[]>([])
  const entries = ref<StatementEntry[]>([])
  const status = ref<LoadStatus>('idle')
  const error = ref<string | null>(null)
  // False when retrying can't help (e.g. 401/403), so the views stop retrying on their own.
  const retryable = ref(true)

  // Bumped when the account changes: an answer that started before it is for a previous person.
  let epoch = 0
  // The latest load: an earlier one that answers late must not replace it.
  let request = 0

  // Statements in review wait for a person to correct or confirm them.
  const needsAttention = computed(() =>
    entries.value.filter((e) => e.statement.status === 'in_review'),
  )

  async function load() {
    const mine = epoch
    const current = ++request
    // Content already shown stays while it refreshes; only a first load shows the skeleton.
    if (status.value !== 'ready') status.value = 'loading'
    error.value = null
    retryable.value = true
    try {
      const found = await groupService.list(false)
      const lists = await Promise.all(found.map((g) => statementService.list(g.id)))
      if (mine !== epoch || current !== request) return
      groups.value = found
      entries.value = found
        .flatMap((g, i) => lists[i]!.map((statement) => ({ statement, groupName: g.name })))
        .sort((a, b) => b.statement.createdAt.localeCompare(a.statement.createdAt))
      status.value = 'ready'
    } catch (err) {
      if (mine !== epoch || current !== request) return
      entries.value = []
      groups.value = []
      error.value = statementErrorMessage(err)
      retryable.value = isRetryableError(err)
      status.value = 'error'
    }
  }

  function clear() {
    epoch += 1
    groups.value = []
    entries.value = []
    status.value = 'idle'
    error.value = null
    retryable.value = true
  }

  watch(
    () => authStore.user?.id ?? null,
    (userId, previousUserId) => {
      if (userId !== previousUserId) clear()
    },
    { flush: 'sync' },
  )

  return { groups, entries, status, error, retryable, needsAttention, load, clear }
})
