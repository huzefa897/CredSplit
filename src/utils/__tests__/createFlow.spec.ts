import { describe, expect, it } from 'vitest'

import { createDoneRoute, createFilesRoute, createGroupRoute } from '@/utils/createFlow'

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
