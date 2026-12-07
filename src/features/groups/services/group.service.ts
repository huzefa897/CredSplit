import { apiGet, apiSend } from '@/shared/services/api'
import { ApiError } from '@/shared/services/apiError'
import type {
  CardDefault,
  Group,
  GroupCard,
  GroupDetail,
  Member,
} from '@/features/groups/types/group'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalid(what: string): never {
  throw new ApiError('invalid-response', `Unexpected ${what} response`)
}

function parseMember(data: unknown): Member {
  if (
    !isRecord(data) ||
    typeof data.id !== 'string' ||
    typeof data.name !== 'string' ||
    typeof data.isActive !== 'boolean' ||
    typeof data.isOwner !== 'boolean' ||
    typeof data.createdAt !== 'string'
  ) {
    invalid('member')
  }
  return {
    id: data.id,
    name: data.name,
    isActive: data.isActive,
    isOwner: data.isOwner,
    createdAt: data.createdAt,
  }
}

export function parseGroup(data: unknown): Group {
  if (
    !isRecord(data) ||
    typeof data.id !== 'string' ||
    typeof data.name !== 'string' ||
    typeof data.timeZone !== 'string' ||
    typeof data.isArchived !== 'boolean' ||
    !(data.archivedAt === null || typeof data.archivedAt === 'string') ||
    typeof data.activeMemberCount !== 'number' ||
    !(data.accountLast4 === null || typeof data.accountLast4 === 'string') ||
    typeof data.createdAt !== 'string'
  ) {
    invalid('group')
  }
  return {
    id: data.id,
    name: data.name,
    timeZone: data.timeZone,
    isArchived: data.isArchived,
    archivedAt: data.archivedAt,
    activeMemberCount: data.activeMemberCount,
    accountLast4: data.accountLast4,
    createdAt: data.createdAt,
  }
}

export function parseGroupDetail(data: unknown): GroupDetail {
  const group = parseGroup(data)
  if (!isRecord(data) || !Array.isArray(data.members)) invalid('group')
  return { ...group, members: data.members.map(parseMember) }
}

const CARD_DEFAULTS: readonly string[] = ['combined', 'member', 'ask']

export function parseCard(data: unknown): GroupCard {
  if (
    !isRecord(data) ||
    typeof data.id !== 'string' ||
    typeof data.last4 !== 'string' ||
    typeof data.label !== 'string' ||
    typeof data.default !== 'string' ||
    !CARD_DEFAULTS.includes(data.default) ||
    !(data.defaultMemberId === null || typeof data.defaultMemberId === 'string') ||
    typeof data.confirmed !== 'boolean'
  ) {
    invalid('card')
  }
  return {
    id: data.id,
    last4: data.last4,
    label: data.label,
    default: data.default as CardDefault,
    defaultMemberId: data.defaultMemberId,
    confirmed: data.confirmed,
  }
}

function parseCardPage(data: unknown): { cards: GroupCard[]; hasNext: boolean } {
  if (!isRecord(data) || !Array.isArray(data.results)) invalid('card list')
  return { cards: data.results.map(parseCard), hasNext: typeof data.next === 'string' }
}

interface GroupPage {
  groups: Group[]
  hasNext: boolean
}

function parseGroupPage(data: unknown): GroupPage {
  if (!isRecord(data) || !Array.isArray(data.results)) invalid('group list')
  return { groups: data.results.map(parseGroup), hasNext: typeof data.next === 'string' }
}

// A safety stop: 50 pages of 20 is far more groups than anyone has.
const MAX_PAGES = 50

// The backend pages the list; read every page so no group is silently missing. Pages are asked
// for by number rather than by following the server's `next` URL.
async function listAll(archived: boolean): Promise<Group[]> {
  const base = `/groups/?archived=${archived}`
  const groups: Group[] = []
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await apiGet(page === 1 ? base : `${base}&page=${page}`, parseGroupPage)
    groups.push(...result.groups)
    if (!result.hasNext) return groups
  }
  throw new ApiError('invalid-response', 'Unexpected group list response')
}

// A group has a handful of cards; every page is read all the same.
async function listCards(groupId: string): Promise<GroupCard[]> {
  const base = `/groups/${groupId}/cards/`
  const cards: GroupCard[] = []
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await apiGet(page === 1 ? base : `${base}?page=${page}`, parseCardPage)
    cards.push(...result.cards)
    if (!result.hasNext) return cards
  }
  throw new ApiError('invalid-response', 'Unexpected card list response')
}

const noBody = () => undefined

export const groupService = {
  list: (archived = false): Promise<Group[]> => listAll(archived),
  get: (id: string): Promise<GroupDetail> => apiGet(`/groups/${id}/`, parseGroupDetail),
  create: (input: { name: string; timeZone: string }): Promise<GroupDetail> =>
    apiSend('post', '/groups/', input, parseGroupDetail),
  update: (id: string, input: { name?: string; timeZone?: string }): Promise<GroupDetail> =>
    apiSend('patch', `/groups/${id}/`, input, parseGroupDetail),
  archive: (id: string): Promise<GroupDetail> =>
    apiSend('post', `/groups/${id}/archive/`, undefined, parseGroupDetail),
  restore: (id: string): Promise<GroupDetail> =>
    apiSend('post', `/groups/${id}/restore/`, undefined, parseGroupDetail),
  addMember: (groupId: string, input: { name: string }): Promise<Member> =>
    apiSend('post', `/groups/${groupId}/members/`, input, parseMember),
  updateMember: (
    groupId: string,
    memberId: string,
    input: { name?: string; isActive?: boolean },
  ): Promise<Member> =>
    apiSend('patch', `/groups/${groupId}/members/${memberId}/`, input, parseMember),
  deleteMember: (groupId: string, memberId: string): Promise<void> =>
    apiSend('delete', `/groups/${groupId}/members/${memberId}/`, undefined, noBody),
  listCards: (groupId: string): Promise<GroupCard[]> => listCards(groupId),
  updateCard: (
    groupId: string,
    cardId: string,
    input: { label?: string; default?: CardDefault; defaultMemberId?: string | null },
  ): Promise<GroupCard> =>
    apiSend('patch', `/groups/${groupId}/cards/${cardId}/`, input, parseCard),
}
