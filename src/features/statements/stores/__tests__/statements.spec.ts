import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/services/apiError'
import { statementService } from '@/features/statements/services/statement.service'
import { useAuthStore } from '@/features/auth/stores/auth'
import {
  statementErrorMessage,
  UploadRefused,
  useStatementsStore,
} from '@/features/statements/stores/statements'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import {
  resetStatementService,
  testReviewDetail,
  testRows,
  testStatement,
  testStatementDetail,
} from '@/test/mocks/statementService'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock(
  '@/features/statements/services/statement.service',
  () => import('@/test/mocks/statementService'),
)

const file = new File(['%PDF-'], 'december.pdf', { type: 'application/pdf' })

beforeEach(() => {
  setActivePinia(createPinia())
  resetAuthService()
  resetStatementService()
})

describe('loading', () => {
  it('loads a group’s statements and its history', async () => {
    const store = useStatementsStore()
    await store.loadStatements('g-1')
    await store.loadAttempts('g-1')

    expect(store.statementsStatus).toBe('ready')
    expect(store.statements).toEqual([testStatement])
    expect(store.attempts).toHaveLength(1)
  })

  it('shows a failed load as an error, never an empty list', async () => {
    vi.mocked(statementService.list).mockRejectedValueOnce(new ApiError('network'))
    const store = useStatementsStore()
    await store.loadStatements('g-1')

    expect(store.statementsStatus).toBe('error')
    expect(store.statementsError).toContain("Couldn't reach the server")
    await store.loadStatements('g-1')
    expect(store.statementsStatus).toBe('ready')
    expect(store.statementsError).toBeNull()
  })

  it('loads one statement with its rows', async () => {
    const store = useStatementsStore()
    await store.loadStatement('s-1')
    expect(store.currentStatus).toBe('ready')
    expect(store.current).toEqual(testStatementDetail)
    expect(store.rows).toEqual(testRows)
  })

  it('fails the whole statement if its rows cannot be read', async () => {
    vi.mocked(statementService.rows).mockRejectedValueOnce(new ApiError('unavailable'))
    const store = useStatementsStore()
    await store.loadStatement('s-1')
    expect(store.currentStatus).toBe('error')
    expect(store.current).toBeNull()
  })

  it('never shows another statement’s rows while one loads', async () => {
    const store = useStatementsStore()
    await store.loadStatement('s-1')
    vi.mocked(statementService.get).mockReturnValueOnce(new Promise(() => {}))
    void store.loadStatement('s-2')
    expect(store.current).toBeNull()
    expect(store.rows).toEqual([])
  })

  it('keeps the statement asked for last when an earlier load answers late', async () => {
    let answerFirst: (detail: typeof testStatementDetail) => void = () => {}
    vi.mocked(statementService.get)
      .mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce({ ...testStatementDetail, id: 'b' })
    const store = useStatementsStore()
    const first = store.loadStatement('a')
    await store.loadStatement('b')
    answerFirst({ ...testStatementDetail, id: 'a' })
    await first
    expect(store.current?.id).toBe('b')
  })

  it('clears everything when the signed-in account changes', async () => {
    const auth = useAuthStore()
    signInAs({ id: 'u1', email: 'a@example.com' })
    await auth.init()
    const store = useStatementsStore()
    await store.loadStatement('s-1')
    await store.loadStatements('g-1')

    signInAs({ id: 'u2', email: 'b@example.com' })
    await auth.init()
    auth.user = { id: 'u2', email: 'b@example.com' }

    expect(store.current).toBeNull()
    expect(store.statements).toEqual([])
  })
})

describe('uploading', () => {
  it('opens the statement the backend answers with and refreshes the lists', async () => {
    const store = useStatementsStore()
    const detail = await store.upload('g-1', { file })

    expect(detail).toEqual(testStatementDetail)
    expect(store.current).toEqual(testStatementDetail)
    expect(store.rows).toEqual(testRows)
    expect(statementService.list).toHaveBeenCalledWith('g-1')
    expect(statementService.attempts).toHaveBeenCalledWith('g-1')
  })

  it('says what a refused file is, in words, and still refreshes the history', async () => {
    vi.mocked(statementService.upload).mockRejectedValueOnce(
      new ApiError('invalid-request', '400', 'encrypted'),
    )
    const store = useStatementsStore()
    const error = await store.upload('g-1', { file }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(UploadRefused)
    expect((error as UploadRefused).message).toContain('password')
    expect(store.current).toBeNull()
    expect(statementService.attempts).toHaveBeenCalled()
  })

  it('carries the existing statement of a duplicate and whether it can be replaced', async () => {
    vi.mocked(statementService.upload).mockRejectedValueOnce(
      new ApiError('conflict', '409', 'same_period', {}, { statementId: 's-9', canReplace: true }),
    )
    const store = useStatementsStore()
    const error = (await store.upload('g-1', { file }).catch((e: unknown) => e)) as UploadRefused
    expect(error).toMatchObject({ code: 'same_period', statementId: 's-9', canReplace: true })
  })

  it('carries the accounts of a changed account', async () => {
    vi.mocked(statementService.upload).mockRejectedValueOnce(
      new ApiError('conflict', '409', 'account_changed', {}, { current: '1234', new: '5678' }),
    )
    const store = useStatementsStore()
    const error = (await store.upload('g-1', { file }).catch((e: unknown) => e)) as UploadRefused
    expect(error).toMatchObject({ currentAccount: '1234', newAccount: '5678' })
  })
})

describe('writes', () => {
  it('apply the whole statement the backend answers and read the rows again', async () => {
    const store = useStatementsStore()
    await store.loadStatement('s-1')
    vi.mocked(statementService.rows).mockClear()
    vi.mocked(statementService.editRow).mockResolvedValueOnce({
      ...testStatementDetail,
      version: 2,
    })

    await store.editRow('s-1', 1, { amountCents: 100 })

    expect(statementService.editRow).toHaveBeenCalledWith('s-1', 1, 1, { amountCents: 100 })
    expect(store.current?.version).toBe(2)
    expect(statementService.rows).toHaveBeenCalledTimes(1)
  })

  it('send the version of the statement on screen', async () => {
    const store = useStatementsStore()
    await store.loadStatement('s-1')
    await store.removeRow('s-1', 2)
    await store.confirmKinds('s-1', [1])
    await store.setParticipants('s-1', ['m-1'])
    await store.setDeclaredTotals('s-1', { debits: 5 })
    await store.addRow('s-1', {
      page: 2,
      lineIndex: 7,
      date: '2025-12-05',
      description: 'SHOP',
      amountCents: 500,
      balanceCents: 1500,
      kind: 'purchase',
    })
    expect(statementService.removeRow).toHaveBeenCalledWith('s-1', 2, 1)
    expect(statementService.confirmKinds).toHaveBeenCalledWith('s-1', 1, [1])
    expect(statementService.setParticipants).toHaveBeenCalledWith('s-1', 1, ['m-1'])
    expect(statementService.setDeclaredTotals).toHaveBeenCalledWith('s-1', 1, { debits: 5 })
    expect(statementService.addRow).toHaveBeenCalled()
  })

  it('change nothing and say why when refused', async () => {
    vi.mocked(statementService.get).mockResolvedValue(testReviewDetail)
    const store = useStatementsStore()
    await store.loadStatement('s-1')
    vi.mocked(statementService.editRow).mockRejectedValueOnce(
      new ApiError('conflict', '409', 'statement_locked'),
    )

    await expect(store.editRow('s-1', 1, { description: 'X' })).rejects.toThrow('verified')
    expect(store.current).toEqual(testReviewDetail)
  })

  it('reload the statement when another window changed it', async () => {
    const store = useStatementsStore()
    await store.loadStatement('s-1')
    vi.mocked(statementService.editRow).mockRejectedValueOnce(
      new ApiError('conflict', '409', 'stale'),
    )
    vi.mocked(statementService.get).mockResolvedValueOnce({ ...testStatementDetail, version: 5 })

    await expect(store.editRow('s-1', 1, { description: 'X' })).rejects.toThrow('reloaded')
    expect(store.current?.version).toBe(5)
  })

  it('refuse a write while no statement is open', async () => {
    const store = useStatementsStore()
    await expect(store.editRow('s-1', 1, { description: 'X' })).rejects.toThrow('No statement')
  })

  it('reprocess takes the answer too', async () => {
    const store = useStatementsStore()
    await store.loadStatement('s-1')
    await store.reprocess('s-1')
    expect(statementService.reprocess).toHaveBeenCalledWith('s-1', testStatementDetail.version)
  })

  it('keep the list row in step with the statement', async () => {
    const store = useStatementsStore()
    await store.loadStatements('g-1')
    await store.loadStatement('s-1')
    vi.mocked(statementService.confirmKinds).mockResolvedValueOnce({
      ...testStatementDetail,
      status: 'in_review',
      correctionsCount: 2,
    })
    await store.confirmKinds('s-1', [1])
    expect(store.statements[0]).toMatchObject({ status: 'in_review', correctionsCount: 2 })
  })
})

describe('discarding and the PDF', () => {
  it('removes a discarded statement from the list and the screen', async () => {
    const store = useStatementsStore()
    await store.loadStatements('g-1')
    await store.loadStatement('s-1')
    await store.discard('s-1', 'g-1')
    expect(store.statements).toEqual([])
    expect(store.current).toBeNull()
  })

  it('keeps a statement that could not be discarded', async () => {
    vi.mocked(statementService.discard).mockRejectedValueOnce(
      new ApiError('conflict', '409', 'statement_finalised'),
    )
    const store = useStatementsStore()
    await store.loadStatements('g-1')
    await expect(store.discard('s-1', 'g-1')).rejects.toThrow('finalised')
    expect(store.statements).toHaveLength(1)
  })

  it('fetches the PDF as a blob', async () => {
    const store = useStatementsStore()
    await expect(store.fetchPdf('s-1')).resolves.toBeInstanceOf(Blob)
  })

  it('words a failed PDF fetch', async () => {
    vi.mocked(statementService.pdf).mockRejectedValueOnce(new ApiError('not-found'))
    await expect(useStatementsStore().fetchPdf('s-1')).rejects.toThrow('no longer exists')
  })
})

describe('statementErrorMessage', () => {
  it.each([
    ['not_pdf', 'invalid-request', "isn't a PDF"],
    ['too_large', 'invalid-request', '10 MB'],
    ['too_many_pages', 'invalid-request', '30 pages'],
    ['no_text_layer', 'invalid-request', 'scan'],
    ['unsupported_format', 'invalid-request', "aren't supported"],
    ['duplicate_file', 'conflict', 'already uploaded'],
    ['group_archived', 'conflict', 'archived'],
  ] as const)('words %s', (code, kind, text) => {
    expect(statementErrorMessage(new ApiError(kind, 'x', code))).toContain(text)
  })

  it('falls back to a field message, then to the general wording', () => {
    expect(
      statementErrorMessage(new ApiError('invalid-request', 'x', null, { amountCents: 'Bad.' })),
    ).toBe('Bad.')
    expect(statementErrorMessage(new ApiError('unavailable'))).toContain('try again')
  })
})
