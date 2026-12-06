import { apiGet, apiSend } from '@/services/api'
import { ApiError } from '@/services/apiError'
import type { Group, GroupDetail, Member } from '@/types/group'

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
    createdAt: data.createdAt,
  }
}

export function parseGroupDetail(data: unknown): GroupDetail {
  const group = parseGroup(data)
  if (!isRecord(data) || !Array.isArray(data.members)) invalid('group')
  return { ...group, members: data.members.map(parseMember) }
}

function parseGroupList(data: unknown): Group[] {
  // Paginated by the backend; a person's groups fit on the first page for now.
  if (!isRecord(data) || !Array.isArray(data.results)) invalid('group list')
  return data.results.map(parseGroup)
}

const noBody = () => undefined

export const groupService = {
  list: (archived = false): Promise<Group[]> =>
    apiGet(`/groups/?archived=${archived}`, parseGroupList),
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
}
