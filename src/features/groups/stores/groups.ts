import { ref } from 'vue'
import { defineStore } from 'pinia'

import { createSessionScope } from '@/shared/stores/sessionScope'
import { ApiError, apiErrorMessage } from '@/shared/services/apiError'
import { groupService } from '@/features/groups/services/group.service'
import { useAuthStore } from '@/features/auth/stores/auth'
import type {
  CardDefault,
  Group,
  GroupCard,
  GroupDetail,
  Member,
} from '@/features/groups/types/group'

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

// What the backend's 409 codes mean to a person.
const CONFLICT_MESSAGES: Record<string, string> = {
  group_archived: 'This group is archived. Restore it to change it.',
  name_taken: 'Another active group already has this name. Rename one of them first.',
  owner_member: "The owner's member can't be deactivated or deleted.",
  last_active_member: 'A group needs at least one active member.',
  member_in_use: 'This member is part of a statement, so it can only be deactivated.',
}

// Why a change failed, in words for the person. A 400's first field message wins.
export function groupErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.kind === 'conflict' && error.code && CONFLICT_MESSAGES[error.code]) {
      return CONFLICT_MESSAGES[error.code]!
    }
    if (error.kind === 'invalid-request') {
      const first = Object.values(error.fieldErrors)[0]
      if (first) return first
    }
    if (error.kind === 'not-found') return 'This group no longer exists.'
  }
  return apiErrorMessage(error)
}

// The signed-in person's groups and the one being looked at. Writes call the backend and change
// state only from what it answers.
export const useGroupsStore = defineStore('groups', () => {
  const authStore = useAuthStore()

  const groups = ref<Group[]>([])
  const groupsStatus = ref<LoadStatus>('idle')
  const groupsError = ref<string | null>(null)

  const archived = ref<Group[]>([])
  const archivedStatus = ref<LoadStatus>('idle')
  const archivedError = ref<string | null>(null)

  const current = ref<GroupDetail | null>(null)
  const currentStatus = ref<LoadStatus>('idle')
  const currentError = ref<string | null>(null)

  // The open group's cards (what each last-four-digits is for).
  const cards = ref<GroupCard[]>([])
  const cardsGroupId = ref<string | null>(null)
  const cardsStatus = ref<LoadStatus>('idle')
  const cardsError = ref<string | null>(null)

  // Answers that arrive after the account changed (or after a newer call) change nothing.
  const scope = createSessionScope(() => authStore.user?.id ?? null, clear)

  async function loadGroups() {
    const live = scope.begin()
    groupsStatus.value = 'loading'
    groupsError.value = null
    try {
      const result = await groupService.list(false)
      if (!live()) return
      groups.value = result
      groupsStatus.value = 'ready'
    } catch (err) {
      if (!live()) return
      groupsError.value = groupErrorMessage(err)
      groupsStatus.value = 'error'
    }
  }

  async function loadArchived() {
    const live = scope.begin()
    archivedStatus.value = 'loading'
    archivedError.value = null
    try {
      const result = await groupService.list(true)
      if (!live()) return
      archived.value = result
      archivedStatus.value = 'ready'
    } catch (err) {
      if (!live()) return
      archivedError.value = groupErrorMessage(err)
      archivedStatus.value = 'error'
    }
  }

  async function loadGroup(id: string) {
    const live = scope.begin('groupRequest')
    // Another group's members must never show under this one's name while it loads.
    if (current.value?.id !== id) current.value = null
    currentStatus.value = 'loading'
    currentError.value = null
    try {
      const result = await groupService.get(id)
      if (!live()) return
      current.value = result
      currentStatus.value = 'ready'
    } catch (err) {
      if (!live()) return
      current.value = null
      currentError.value = groupErrorMessage(err)
      currentStatus.value = 'error'
    }
  }

  async function loadCards(groupId: string) {
    const live = scope.begin('cardsRequest')
    if (cardsGroupId.value !== groupId) cards.value = []
    cardsGroupId.value = groupId
    cardsStatus.value = 'loading'
    cardsError.value = null
    try {
      const result = await groupService.listCards(groupId)
      if (!live()) return
      cards.value = result
      cardsStatus.value = 'ready'
    } catch (err) {
      if (!live()) return
      cardsError.value = groupErrorMessage(err)
      cardsStatus.value = 'error'
    }
  }

  // The writes below throw the backend's refusal as an Error carrying a person-readable message,
  // so the form that made the request can show it inline and keep what was typed. An answer
  // that arrives after the account changed belongs to the previous person: it changes nothing.
  async function write<T>(action: () => Promise<T>): Promise<T> {
    const live = scope.begin()
    let result: T
    try {
      result = await action()
    } catch (err) {
      throw new Error(groupErrorMessage(err))
    }
    if (!live()) throw new Error('You signed out before this change finished.')
    return result
  }

  function setCurrent(detail: GroupDetail) {
    current.value = detail
    currentStatus.value = 'ready'
  }

  // An answer about a group that is no longer the one shown must not replace it.
  function updateCurrent(detail: GroupDetail) {
    if (current.value?.id === detail.id) setCurrent(detail)
  }

  // A changed group's row in the lists follows the answer, and a new or restored one joins.
  function syncLists(detail: GroupDetail) {
    const { members: _members, ...group } = detail
    groups.value = detail.isArchived
      ? groups.value.filter((g) => g.id !== group.id)
      : [...groups.value.filter((g) => g.id !== group.id), group].sort((a, b) =>
          a.name.localeCompare(b.name),
        )
    archived.value = detail.isArchived
      ? [...archived.value.filter((g) => g.id !== group.id), group]
      : archived.value.filter((g) => g.id !== group.id)
  }

  async function createGroup(input: { name: string; timeZone: string }): Promise<GroupDetail> {
    const detail = await write(() => groupService.create(input))
    setCurrent(detail)
    syncLists(detail)
    return detail
  }

  async function updateGroup(id: string, input: { name?: string; timeZone?: string }) {
    const detail = await write(() => groupService.update(id, input))
    updateCurrent(detail)
    syncLists(detail)
  }

  async function archiveGroup(id: string) {
    const detail = await write(() => groupService.archive(id))
    updateCurrent(detail)
    syncLists(detail)
  }

  async function restoreGroup(id: string) {
    const detail = await write(() => groupService.restore(id))
    updateCurrent(detail)
    syncLists(detail)
  }

  // Member writes refetch the group: the backend decides the order and the active count.
  async function refreshCurrent(id: string) {
    const live = scope.begin()
    const detail = await groupService.get(id)
    if (!live()) return
    updateCurrent(detail)
    syncLists(detail)
  }

  async function addMember(groupId: string, name: string): Promise<Member> {
    const member = await write(() => groupService.addMember(groupId, { name }))
    await refreshCurrent(groupId).catch(() => undefined)
    return member
  }

  async function renameMember(groupId: string, memberId: string, name: string) {
    await write(() => groupService.updateMember(groupId, memberId, { name }))
    await refreshCurrent(groupId).catch(() => undefined)
  }

  async function setMemberActive(groupId: string, memberId: string, isActive: boolean) {
    await write(() => groupService.updateMember(groupId, memberId, { isActive }))
    await refreshCurrent(groupId).catch(() => undefined)
  }

  async function deleteMember(groupId: string, memberId: string) {
    await write(() => groupService.deleteMember(groupId, memberId))
    await refreshCurrent(groupId).catch(() => undefined)
  }

  async function updateCard(
    groupId: string,
    cardId: string,
    input: { label?: string; default?: CardDefault; defaultMemberId?: string | null },
  ): Promise<GroupCard> {
    const card = await write(() => groupService.updateCard(groupId, cardId, input))
    if (cardsGroupId.value === groupId) {
      cards.value = cards.value.map((c) => (c.id === card.id ? card : c))
    }
    return card
  }

  function clear() {
    scope.invalidate()
    cards.value = []
    cardsGroupId.value = null
    cardsStatus.value = 'idle'
    cardsError.value = null
    groups.value = []
    groupsStatus.value = 'idle'
    groupsError.value = null
    archived.value = []
    archivedStatus.value = 'idle'
    archivedError.value = null
    current.value = null
    currentStatus.value = 'idle'
    currentError.value = null
  }

  return {
    groups,
    groupsStatus,
    groupsError,
    archived,
    archivedStatus,
    archivedError,
    current,
    currentStatus,
    currentError,
    loadGroups,
    loadArchived,
    cards,
    cardsStatus,
    cardsError,
    loadCards,
    updateCard,
    loadGroup,
    createGroup,
    updateGroup,
    archiveGroup,
    restoreGroup,
    addMember,
    renameMember,
    setMemberActive,
    deleteMember,
    clear,
  }
})
