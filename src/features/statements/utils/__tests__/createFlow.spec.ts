import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'

import {
  createDoneRoute,
  createFilesRoute,
  createGroupRoute,
  goBack,
} from '@/features/statements/utils/createFlow'

describe('createFlow routes', () => {
  it('keeps the journey under its own route names, carrying the bank', () => {
    expect(createGroupRoute('anz')).toEqual({ name: 'create-group', query: { bank: 'anz' } })
    expect(createFilesRoute('g-1', 'anz')).toEqual({
      name: 'create-files',
      params: { id: 'g-1' },
      query: { bank: 'anz' },
    })
    expect(createFilesRoute('g-1')).toMatchObject({ query: {} })
    expect(createDoneRoute('s-1')).toEqual({ name: 'statement', params: { id: 's-1' } })
  })
})

describe('goBack', () => {
  const fake = () =>
    ({ back: vi.fn(), push: vi.fn() }) as unknown as Router & {
      back: ReturnType<typeof vi.fn>
      push: ReturnType<typeof vi.fn>
    }
  afterEach(() => window.history.replaceState(null, ''))

  it('follows the history, so Back cannot loop between two steps', () => {
    window.history.replaceState({ back: '/create' }, '')
    const router = fake()
    goBack(router, { name: 'home' })

    expect(router.back).toHaveBeenCalled()
    expect(router.push).not.toHaveBeenCalled()
  })

  it('goes to the fallback when there is nothing to go back to', () => {
    window.history.replaceState(null, '')
    const router = fake()
    goBack(router, { name: 'home' })

    expect(router.push).toHaveBeenCalledWith({ name: 'home' })
    expect(router.back).not.toHaveBeenCalled()
  })
})
