import type { RouteLocationRaw, Router } from 'vue-router'

// The new-statement journey (bank, group, files, members) lives under /create and has its own
// routes and store: it never reuses the Groups or Statements screens' routes or state.
export const CREATE_STEPS = ['bank', 'group', 'files', 'members'] as const

export const createGroupRoute = (bank: string): RouteLocationRaw => ({
  name: 'create-group',
  query: { bank },
})

export const createFilesRoute = (groupId: string, bank?: string): RouteLocationRaw => ({
  name: 'create-files',
  params: { id: groupId },
  query: bank ? { bank } : {},
})

// Where a finished read lands: the statement, to choose who shares it.
export const createDoneRoute = (statementId: string): RouteLocationRaw => ({
  name: 'statement',
  params: { id: statementId },
})

// Back follows the browser's history, so a step never pushes the step before it as a new entry
// (that made Back loop between two steps). With no history (a direct link) it goes to the fallback.
export function goBack(router: Router, fallback: RouteLocationRaw): void {
  if (window.history.state?.back) router.back()
  else void router.push(fallback)
}
