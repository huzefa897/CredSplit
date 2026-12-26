import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/shared/services/api'
import { ApiError } from '@/shared/services/apiError'
import {
  assignmentService,
  parseAssignedRow,
  parseCategory,
  parseProgress,
  parseSummary,
  parseWriteResult,
} from '@/features/assignments/services/assignment.service'
import { countsOf, result, testAssignedRows, testSummary } from '@/test/mocks/assignmentService'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.unmock('@/features/assignments/services/assignment.service')

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('parseAssignedRow', () => {
  it('reads a row with its shares and keeps only the known fields', () => {
    const assigned = {
      ...testAssignedRows[0],
      status: 'assigned',
      shares: [{ memberId: 'm-1', shares: 9, amountCents: 4131 }],
      extra: 'x',
    }
    expect(parseAssignedRow(assigned)).toEqual({ ...assigned, extra: undefined })
  })

  it.each([
    ['not an object', null],
    ['an unknown status', { ...testAssignedRows[0], status: 'done' }],
    ['a fractional amount (money is whole cents)', { ...testAssignedRows[0], amountCents: 1.5 }],
    [
      'a share without an integer count',
      { ...testAssignedRows[0], shares: [{ memberId: 'm', shares: 1.5, amountCents: 1 }] },
    ],
    [
      'a share amount in dollars',
      { ...testAssignedRows[0], shares: [{ memberId: 'm', shares: 1, amountCents: 1.5 }] },
    ],
    ['an unknown suggestion source', { ...testAssignedRows[0], suggestedBy: 'magic' }],
    ['a missing version', { ...testAssignedRows[0], version: undefined }],
  ])('rejects %s', (_label, data) => {
    expect(() => parseAssignedRow(data)).toThrow(ApiError)
  })
})

describe('the other parsers', () => {
  it('reads progress, categories and a write result', () => {
    const progress = countsOf(testAssignedRows)
    expect(parseProgress(progress)).toEqual(progress)
    expect(parseCategory({ id: 'c', name: 'x', archived: false })).toEqual({
      id: 'c',
      name: 'x',
      archived: false,
    })
    const written = result(testAssignedRows)
    expect(parseWriteResult(written)).toEqual(written)
  })

  it.each([
    () => parseProgress({ total: 1 }),
    () => parseCategory({ id: 'c', name: 'x' }),
    () => parseWriteResult({ rows: [], progress: countsOf([]), canUndo: 'yes' }),
  ])('rejects malformed answers', (parse) => {
    expect(parse).toThrow(ApiError)
  })
})

describe('assignmentService', () => {
  it('reads every page of rows, with the filters in the query', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValueOnce({ data: { next: 'more', results: [testAssignedRows[0]] } })
      .mockResolvedValueOnce({ data: { next: null, results: [testAssignedRows[1]] } })
    const rows = await assignmentService.rows('s-1', {
      status: ['assigned', 'skipped'],
      q: 'cafe',
      minAmountCents: 100,
    })
    expect(rows.map((r) => r.id)).toEqual([1, 2])
    const first = String(get.mock.calls[0]![0])
    expect(first).toContain('/statements/s-1/assignments/?')
    expect(first).toContain('pageSize=500')
    expect(first).toContain('status=assigned%2Cskipped')
    expect(first).toContain('q=cafe')
    expect(first).toContain('minAmount=100')
    expect(String(get.mock.calls[1]![0])).toContain('page=2')
  })

  it('asks the backend for a split preview and reads the parts', async () => {
    const answer = {
      parts: [{ memberId: 'm-1', shares: 9, amountCents: 12600 }],
      allocatedCents: 12600,
    }
    const request = vi.spyOn(api, 'request').mockResolvedValue({ data: answer })
    await expect(
      assignmentService.previewSplit('s-1', 14000, { shares: { 'm-1': 9 } }),
    ).resolves.toEqual(answer)
    expect(request).toHaveBeenCalledWith({
      method: 'post',
      url: '/statements/s-1/assignments/preview/',
      data: { amountCents: 14000, allocation: { shares: { 'm-1': 9 } } },
    })
  })

  it('refuses a malformed split preview', async () => {
    vi.spyOn(api, 'request').mockResolvedValue({ data: { parts: 'x', allocatedCents: 1 } })
    await expect(
      assignmentService.previewSplit('s-1', 1, { combined: true }),
    ).rejects.toBeInstanceOf(ApiError)
  })

  it('sends the allocation and versions, never an amount', async () => {
    const request = vi.spyOn(api, 'request').mockResolvedValue({ data: result([]) })
    await assignmentService.assign(
      's-1',
      [1, 2],
      { shares: { m: 9 } },
      { version: 3, rowVersions: { '1': 0 } },
      'c-1',
    )
    expect(request).toHaveBeenCalledWith({
      method: 'post',
      url: '/statements/s-1/assignments/',
      data: {
        rowIds: [1, 2],
        allocation: { shares: { m: 9 } },
        version: 3,
        rowVersions: { '1': 0 },
        categoryId: 'c-1',
      },
    })
  })

  it('leaves the category out of an assign that does not name one, and accepts all without rowIds', async () => {
    const request = vi.spyOn(api, 'request').mockResolvedValue({ data: result([]) })
    await assignmentService.assign('s-1', [1], { combined: true }, { version: 1 })
    expect(request.mock.calls[0]![0]?.data).not.toHaveProperty('categoryId')
    await assignmentService.acceptSuggestions('s-1', { version: 1 })
    expect(request.mock.calls[1]![0]?.data).toEqual({ version: 1 })
  })

  it('turns a 409 into an ApiError with its code and details', async () => {
    vi.spyOn(api, 'request').mockRejectedValue(
      Object.assign(new Error('x'), {
        isAxiosError: true,
        response: { status: 409, data: { code: 'stale_rows', rowIds: [1] } },
      }),
    )
    await expect(assignmentService.skip('s-1', [1], { version: 1 })).rejects.toMatchObject({
      kind: 'conflict',
      code: 'stale_rows',
      details: { rowIds: [1] },
    })
  })

  it('reads and writes categories', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: [{ id: 'c', name: 'x', archived: false }] })
    expect(await assignmentService.categories(true)).toHaveLength(1)
    expect(vi.mocked(api.get).mock.calls[0]![0]).toBe('/categories/?includeArchived=1')
    const del = vi.spyOn(api, 'delete').mockResolvedValue({ data: undefined })
    await assignmentService.deleteCategory('c')
    expect(del).toHaveBeenCalledWith('/categories/c/')
  })
})

describe('parseSummary', () => {
  it('reads each person with their total in whole cents', () => {
    expect(parseSummary({ ...testSummary, extra: 1 })).toEqual(testSummary)
  })

  it.each([
    ['not an object', null],
    [
      'a fractional total',
      { ...testSummary, people: [{ ...testSummary.people[0], totalCents: 1.5 }] },
    ],
    ['no people list', { ...testSummary, people: 'x' }],
    ['no complete flag', { ...testSummary, complete: 'yes' }],
  ])('refuses %s', (_name, data) => {
    expect(() => parseSummary(data)).toThrow(ApiError)
  })

  it('is read from the summary endpoint', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: testSummary })
    await expect(assignmentService.summary('s-1')).resolves.toEqual(testSummary)
    expect(vi.mocked(api.get).mock.calls[0]![0]).toBe('/statements/s-1/summary/')
  })
})
