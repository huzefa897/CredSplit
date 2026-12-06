import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/services/api'
import { ApiError } from '@/services/apiError'
import { groupService, parseGroup, parseGroupDetail } from '@/services/group.service'
import { testGroup, testGroupDetail, testMember } from '@/test/mocks/groupService'

vi.mock('@/services/auth.service', () => import('@/test/mocks/authService'))
vi.unmock('@/services/group.service')

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('parseGroup', () => {
  it('reads a valid group and keeps only the known fields', () => {
    expect(parseGroup({ ...testGroup, owner: 5 })).toEqual(testGroup)
  })

  it.each([
    ['not an object', null],
    ['a missing name', { ...testGroup, name: undefined }],
    ['a string count', { ...testGroup, activeMemberCount: '2' }],
    ['a missing archived flag', { ...testGroup, isArchived: undefined }],
  ])('rejects %s', (_label, data) => {
    expect(() => parseGroup(data)).toThrow(ApiError)
  })
})

describe('parseGroupDetail', () => {
  it('reads the members too', () => {
    expect(parseGroupDetail(testGroupDetail)).toEqual(testGroupDetail)
  })

  it('rejects a malformed member', () => {
    const bad = { ...testGroupDetail, members: [{ ...testMember, isActive: 'yes' }] }
    expect(() => parseGroupDetail(bad)).toThrow(ApiError)
  })

  it('rejects a missing member list', () => {
    expect(() => parseGroupDetail(testGroup)).toThrow(ApiError)
  })
})

describe('groupService', () => {
  it('lists active groups from the first page', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { results: [testGroup] } })

    await expect(groupService.list()).resolves.toEqual([testGroup])
    expect(get).toHaveBeenCalledWith('/groups/?archived=false')
  })

  it('lists every page, not only the first', async () => {
    const second = { ...testGroup, id: 'g2', name: 'Second' }
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValueOnce({ data: { results: [testGroup], next: 'http://x/?page=2' } })
      .mockResolvedValueOnce({ data: { results: [second], next: null } })

    await expect(groupService.list()).resolves.toEqual([testGroup, second])
    expect(get).toHaveBeenNthCalledWith(2, '/groups/?archived=false&page=2')
  })

  it('lists archived groups', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { results: [] } })

    await groupService.list(true)
    expect(get).toHaveBeenCalledWith('/groups/?archived=true')
  })

  it('rejects a list that is not paginated', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: [testGroup] })

    await expect(groupService.list()).rejects.toMatchObject({ kind: 'invalid-response' })
  })

  it('creates, updates, archives and restores through the group URLs', async () => {
    const request = vi.spyOn(api, 'request').mockResolvedValue({ data: testGroupDetail })

    await groupService.create({ name: 'Flat 12', timeZone: 'UTC' })
    await groupService.update('g-1', { name: 'Flat' })
    await groupService.archive('g-1')
    await groupService.restore('g-1')

    expect(request.mock.calls.map(([c]) => [c.method, c.url])).toEqual([
      ['post', '/groups/'],
      ['patch', '/groups/g-1/'],
      ['post', '/groups/g-1/archive/'],
      ['post', '/groups/g-1/restore/'],
    ])
  })

  it('manages members through the member URLs', async () => {
    const request = vi.spyOn(api, 'request').mockResolvedValue({ data: testMember })

    await groupService.addMember('g-1', { name: 'Alex' })
    await groupService.updateMember('g-1', 'm-alex', { isActive: false })
    await groupService.deleteMember('g-1', 'm-alex')

    expect(request.mock.calls.map(([c]) => [c.method, c.url])).toEqual([
      ['post', '/groups/g-1/members/'],
      ['patch', '/groups/g-1/members/m-alex/'],
      ['delete', '/groups/g-1/members/m-alex/'],
    ])
  })
})
