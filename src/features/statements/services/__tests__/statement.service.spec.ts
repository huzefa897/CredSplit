import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/shared/services/api'
import { ApiError } from '@/shared/services/apiError'
import {
  parseAttempt,
  parseRow,
  parseStatement,
  parseStatementDetail,
  statementService,
} from '@/features/statements/services/statement.service'
import {
  testAttempt,
  testReviewDetail,
  testRows,
  testStatement,
  testStatementDetail,
} from '@/test/mocks/statementService'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.unmock('@/features/statements/services/statement.service')

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('parseStatement', () => {
  it('reads a valid statement and keeps only the known fields', () => {
    expect(parseStatement({ ...testStatement, fingerprint: 'abc' })).toEqual(testStatement)
  })

  it.each([
    ['not an object', null],
    ['an unknown status', { ...testStatement, status: 'done' }],
    ['a fractional balance (money is whole cents)', { ...testStatement, closingBalanceCents: 1.5 }],
    ['a string balance', { ...testStatement, openingBalanceCents: '100' }],
    ['a missing period', { ...testStatement, periodStart: undefined }],
  ])('rejects %s', (_label, data) => {
    expect(() => parseStatement(data)).toThrow(ApiError)
  })
})

describe('parseStatementDetail', () => {
  it('reads the checks, corrections and unmatched lines', () => {
    expect(parseStatementDetail(testReviewDetail)).toEqual(testReviewDetail)
  })

  it.each([
    ['a float total', { ...testStatementDetail, declaredTotals: { debits: 1.5 } }],
    ['a missing version', { ...testStatementDetail, version: undefined }],
    ['a malformed check', { ...testStatementDetail, checks: [{ name: 'x' }] }],
    ['a string row id', { ...testStatementDetail, kindReviewRowIds: ['1'] }],
    ['a malformed warning', { ...testStatementDetail, warnings: [{ code: 1 }] }],
  ])('rejects %s', (_label, data) => {
    expect(() => parseStatementDetail(data)).toThrow(ApiError)
  })
})

describe('parseRow and parseAttempt', () => {
  it('read valid ones', () => {
    expect(parseRow(testRows[0])).toEqual(testRows[0])
    expect(parseAttempt(testAttempt)).toEqual(testAttempt)
  })

  it.each([
    ['a float amount', { ...testRows[0], amountCents: 45.9 }],
    ['an unknown kind', { ...testRows[0], kind: 'gift' }],
    ['a missing source text', { ...testRows[0], sourceText: undefined }],
  ])('rejects a row with %s', (_label, data) => {
    expect(() => parseRow(data)).toThrow(ApiError)
  })

  it('rejects an attempt with an unknown result', () => {
    expect(() => parseAttempt({ ...testAttempt, result: 'lost' })).toThrow(ApiError)
  })
})

describe('statementService', () => {
  it('lists every page of statements', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValueOnce({ data: { results: [testStatement], next: 'http://x/?page=2' } })
      .mockResolvedValueOnce({ data: { results: [{ ...testStatement, id: 's-2' }], next: null } })

    await expect(statementService.list('g-1')).resolves.toHaveLength(2)
    expect(get).toHaveBeenNthCalledWith(1, '/groups/g-1/statements/')
    expect(get).toHaveBeenNthCalledWith(2, '/groups/g-1/statements/?page=2')
  })

  it('rejects a list that is not paginated', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: [testStatement] })
    await expect(statementService.list('g-1')).rejects.toMatchObject({ kind: 'invalid-response' })
  })

  it('reads the history, one statement and its rows', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValueOnce({ data: { results: [testAttempt], next: null } })
      .mockResolvedValueOnce({ data: testStatementDetail })
      .mockResolvedValueOnce({ data: testRows })

    await expect(statementService.attempts('g-1')).resolves.toEqual([testAttempt])
    await expect(statementService.get('s-1')).resolves.toEqual(testStatementDetail)
    await expect(statementService.rows('s-1')).resolves.toEqual(testRows)
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      '/groups/g-1/upload-attempts/',
      '/statements/s-1/',
      '/statements/s-1/rows/',
    ])
  })

  it('rejects rows that are not a list', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { results: [] } })
    await expect(statementService.rows('s-1')).rejects.toMatchObject({ kind: 'invalid-response' })
  })

  it('uploads the file as multipart form data', async () => {
    const request = vi.spyOn(api, 'request').mockResolvedValue({ data: testStatementDetail })
    const file = new File(['%PDF-'], 'december.pdf', { type: 'application/pdf' })

    await statementService.upload('g-1', { file, replaces: 's-9', confirmAccount: true })

    const config = request.mock.calls[0]![0]
    expect([config.method, config.url]).toEqual(['post', '/groups/g-1/statements/'])
    const form = config.data as FormData
    expect(form.get('file')).toBeInstanceOf(File)
    expect(form.get('replaces')).toBe('s-9')
    expect(form.get('confirmAccount')).toBe('true')
  })

  it('sends only what was asked for in an upload', async () => {
    const request = vi.spyOn(api, 'request').mockResolvedValue({ data: testStatementDetail })
    await statementService.upload('g-1', { file: new File(['x'], 'a.pdf') })
    const form = request.mock.calls[0]![0].data as FormData
    expect([...form.keys()]).toEqual(['file'])
  })

  it('turns a refused upload into an ApiError with the backend code and details', async () => {
    vi.spyOn(api, 'request').mockRejectedValue(
      Object.assign(new Error('409'), {
        isAxiosError: true,
        response: { status: 409, data: { code: 'duplicate_file', statementId: 's-1' } },
      }),
    )
    const error = await statementService
      .upload('g-1', { file: new File(['x'], 'a.pdf') })
      .catch((e: unknown) => e)
    expect(error).toMatchObject({ kind: 'conflict', code: 'duplicate_file' })
    expect((error as ApiError).details.statementId).toBe('s-1')
  })

  it('sends every write with the version the person saw', async () => {
    const request = vi.spyOn(api, 'request').mockResolvedValue({ data: testStatementDetail })

    await statementService.editRow('s-1', 4, 3, { amountCents: 1200 })
    await statementService.addRow('s-1', 3, {
      page: 2,
      lineIndex: 7,
      date: '2025-12-05',
      description: 'SHOP',
      amountCents: 500,
      balanceCents: 1500,
      kind: 'purchase',
    })
    await statementService.removeRow('s-1', 4, 3)
    await statementService.setDeclaredTotals('s-1', 3, { debits: 100 })
    await statementService.confirmKinds('s-1', 3, [4])
    await statementService.setParticipants('s-1', 3, ['m-1'])
    await statementService.reprocess('s-1', 3)

    expect(request.mock.calls.map(([c]) => [c.method, c.url, c.data])).toEqual([
      ['patch', '/statements/s-1/rows/4/', { version: 3, amountCents: 1200 }],
      [
        'post',
        '/statements/s-1/rows/',
        expect.objectContaining({ version: 3, page: 2, lineIndex: 7, amountCents: 500 }),
      ],
      ['delete', '/statements/s-1/rows/4/', { version: 3 }],
      ['patch', '/statements/s-1/', { version: 3, declaredTotals: { debits: 100 } }],
      ['post', '/statements/s-1/confirm-kinds/', { version: 3, rowIds: [4] }],
      ['put', '/statements/s-1/participants/', { version: 3, memberIds: ['m-1'] }],
      ['post', '/statements/s-1/reprocess/', { version: 3 }],
    ])
  })

  it('discards a statement', async () => {
    const request = vi.spyOn(api, 'request').mockResolvedValue({ data: '' })
    await expect(statementService.discard('s-1')).resolves.toBeUndefined()
    expect(request.mock.calls[0]![0]).toMatchObject({ method: 'delete', url: '/statements/s-1/' })
  })

  it('fetches the PDF as a blob with the sign-in, not through a link', async () => {
    const blob = new Blob(['%PDF-'])
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: blob })
    await expect(statementService.pdf('s-1')).resolves.toBe(blob)
    expect(get).toHaveBeenCalledWith('/statements/s-1/pdf/', { responseType: 'blob' })
  })

  it('fails the PDF fetch as an ApiError', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new Error('offline'))
    await expect(statementService.pdf('s-1')).rejects.toBeInstanceOf(ApiError)
  })
})
