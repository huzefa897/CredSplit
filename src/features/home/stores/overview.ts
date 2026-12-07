import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { createSessionScope } from '@/shared/stores/sessionScope'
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

  // Answers that arrive after the account changed (or after a newer call) change nothing.
  const scope = createSessionScope(() => authStore.user?.id ?? null, clear)

  // Statements in review wait for a person to correct or confirm them.
  const needsAttention = computed(() =>
    entries.value.filter((e) => e.statement.status === 'in_review'),
  )

  async function load() {
    const live = scope.begin('request')
    status.value = 'loading'
    error.value = null
    try {
      const found = await groupService.list(false)
      const lists = await Promise.all(found.map((g) => statementService.list(g.id)))
      if (!live()) return
      groups.value = found
      entries.value = found
        .flatMap((g, i) => lists[i]!.map((statement) => ({ statement, groupName: g.name })))
        .sort((a, b) => b.statement.createdAt.localeCompare(a.statement.createdAt))
      status.value = 'ready'
    } catch (err) {
      if (!live()) return
      entries.value = []
      groups.value = []
      error.value = statementErrorMessage(err)
      status.value = 'error'
    }
  }

  function clear() {
    scope.invalidate()
    groups.value = []
    entries.value = []
    status.value = 'idle'
    error.value = null
  }

  return { groups, entries, status, error, needsAttention, load, clear }
})
