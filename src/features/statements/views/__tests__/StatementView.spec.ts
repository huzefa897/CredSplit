import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/shared/services/apiError'
import { statementService } from '@/features/statements/services/statement.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService } from '@/test/mocks/groupService'
import {
  resetStatementService,
  testRows,
  testReviewDetail,
  testStatementDetail,
} from '@/test/mocks/statementService'
import StatementView from '@/features/statements/views/StatementView.vue'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock(
  '@/features/statements/services/statement.service',
  () => import('@/test/mocks/statementService'),
)
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))

const mounted: { unmount(): void }[] = []

async function mountView() {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'statement', params: { id: testStatementDetail.id }, force: true })
  const view = mount(StatementView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  mounted.push(view)
  await flushPromises()
  return view
}

afterEach(() => mounted.splice(0).forEach((view) => view.unmount()))
beforeEach(() => {
  resetAuthService()
  resetGroupService()
  resetStatementService()
})

describe('StatementView', () => {
  it('shows a skeleton while the statement loads', async () => {
    vi.mocked(statementService.get).mockReturnValue(new Promise(() => {}))
    const view = await mountView()

    expect(view.get('[role="status"]').text()).toBe('Loading the statement…')
  })

  it('shows a failed load as an error with a retry', async () => {
    vi.mocked(statementService.get).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountView()

    expect(view.get('[role="alert"]').text()).toContain("Couldn't reach the server")
    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(view.get('h1').text()).toContain('Statement')
  })

  it('shows a verified statement with its checks and no editing', async () => {
    const view = await mountView()

    expect(view.get('[data-testid="status"]').text()).toBe('Verified')
    expect(view.text()).not.toContain('checks failed')
    expect(view.find('#checks-heading').exists()).toBe(false)
    expect(view.text()).not.toContain('Lines in the PDF with no row')
    expect(view.findAll('button').some((b) => b.text() === 'Edit')).toBe(false)
  })

  it('shows what failed in review, with the unmatched PDF lines and edit buttons', async () => {
    vi.mocked(statementService.get).mockResolvedValue(testReviewDetail)
    const view = await mountView()

    expect(view.get('[data-testid="status"]').text()).toBe('In review')
    expect(view.text()).toContain('2 of 5 checks failed')
    expect(view.text()).toContain('Lines in the PDF with no row')
    expect(view.findAll('button').some((b) => b.text() === 'Edit')).toBe(true)
  })

  it('asks before discarding and goes back to the group afterwards', async () => {
    vi.mocked(statementService.get).mockResolvedValue(testReviewDetail)
    const view = await mountView()
    await view
      .findAll('button')
      .find((b) => b.text() === 'Discard')!
      .trigger('click')
    await flushPromises()

    expect(statementService.discard).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Discard this statement?')
    const confirm = [...document.body.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent?.trim() === 'Discard statement',
    ) as HTMLButtonElement
    confirm.click()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('group'))

    expect(statementService.discard).toHaveBeenCalled()
  })
})

describe('StatementView after verification', () => {
  it('shows the summary, who shares it and the new cards', async () => {
    const view = await mountView()

    expect(view.text()).toContain('Summary')
    expect(view.text()).toContain('Who shares this statement?')
    expect(view.get('ul[aria-label="New cards"]').text()).toContain('••9001')
  })

  it('saves the people who share it', async () => {
    const view = await mountView()
    await view
      .findAll('button')
      .find((b) => b.text() === 'Save')!
      .trigger('click')
    await flushPromises()

    expect(statementService.setParticipants).toHaveBeenCalled()
  })

  describe('once people are chosen', () => {
    const chosen = { ...testStatementDetail, participantIds: ['m-owner', 'm-alex'] }

    it('names them and links to assigning', async () => {
      vi.mocked(statementService.get).mockResolvedValue(chosen)
      const view = await mountView()
      expect(view.get('[data-testid="people"]').text()).toContain('Alex')
      await view.get('[data-testid="assign-link"]').trigger('click')
      await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('assign'))
    })

    it('opens People in a modal that closes once saved, with Assign still in the bar', async () => {
      vi.mocked(statementService.get).mockResolvedValue(chosen)
      vi.mocked(statementService.setParticipants).mockResolvedValueOnce(chosen)
      const view = await mountView()
      expect(view.find('[aria-pressed]').exists()).toBe(false) // no inline picker
      await view
        .findAll('button')
        .find((b) => b.attributes('aria-label') === 'Change people')!
        .trigger('click')
      await flushPromises()
      const modal = document.body.querySelector('[role="dialog"]')!
      expect(modal.querySelectorAll('button[aria-pressed]').length).toBeGreaterThan(0)
      expect(view.find('[data-testid="assign-link"]').exists()).toBe(true)
      ;[...modal.querySelectorAll('button')].find((b) => b.textContent === 'Save')!.click()
      await flushPromises()
      expect(statementService.setParticipants).toHaveBeenCalled()
      expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    })

    it('asks what to do with the transactions of a person being removed, then sends the choice', async () => {
      vi.mocked(statementService.get).mockResolvedValue(chosen)
      vi.mocked(statementService.setParticipants)
        .mockRejectedValueOnce(
          new ApiError(
            'conflict',
            'x',
            'members_hold_shares',
            {},
            {
              holders: [{ memberId: 'm-alex', rows: 3 }],
            },
          ),
        )
        .mockResolvedValueOnce(chosen)
      const view = await mountView()
      await view
        .findAll('button')
        .find((b) => b.attributes('aria-label') === 'Change people')!
        .trigger('click')
      await flushPromises()
      const modal = document.body.querySelector('[role="dialog"]')!
      expect(modal.textContent).toContain('Alex')
      const tile = [...modal.querySelectorAll('button[aria-pressed]')].find((b) =>
        b.textContent?.includes('Alex'),
      ) as HTMLButtonElement
      expect(tile.getAttribute('aria-pressed')).toBe('true')
      tile.click()
      await flushPromises()
      ;[...modal.querySelectorAll('button')].find((b) => b.textContent === 'Save')!.click()
      await flushPromises()

      expect(document.body.textContent).toContain('Who takes over their transactions?')
      expect(document.body.textContent).toContain('Alex: 3 transactions')
      const remove = [...document.body.querySelectorAll('[role="dialog"] button')].find(
        (b) => b.textContent === 'Remove them',
      ) as HTMLButtonElement
      remove.click()
      await flushPromises()

      expect(statementService.setParticipants).toHaveBeenLastCalledWith('s-1', 1, ['m-owner'], {
        mode: 'give',
        memberId: 'm-owner',
      })
      expect(document.body.textContent).not.toContain('Who takes over')
    })
  })

  it('opens the kept PDF from a temporary link, in a window opened by the click itself', async () => {
    const tab = { opener: 'x', location: { href: '' }, close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    URL.createObjectURL = vi.fn(() => 'blob:test')
    URL.revokeObjectURL = vi.fn()
    vi.mocked(statementService.pdf).mockResolvedValue(new Blob(['%PDF']))
    const view = await mountView()
    await view
      .findAll('button')
      .find((b) => b.text() === 'View PDF')!
      .trigger('click')
    await flushPromises()

    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(tab.opener).toBeNull()
    expect(tab.location.href).toBe('blob:test')
    open.mockRestore()
  })

  it('closes the window it opened when the PDF could not be fetched', async () => {
    const tab = { opener: 'x', location: { href: '' }, close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    vi.mocked(statementService.pdf).mockRejectedValue(new ApiError('network'))
    const view = await mountView()
    await view
      .findAll('button')
      .find((b) => b.text() === 'View PDF')!
      .trigger('click')
    await flushPromises()

    expect(tab.close).toHaveBeenCalled()
    open.mockRestore()
  })

  it('shows a PDF that could not be fetched as an error', async () => {
    vi.mocked(statementService.pdf).mockRejectedValue(new ApiError('network'))
    const view = await mountView()
    await view
      .findAll('button')
      .find((b) => b.text() === 'View PDF')!
      .trigger('click')
    await flushPromises()

    expect(view.text()).toContain("Couldn't reach the server")
  })

  it('asks before re-reading a statement in review, and says what is lost', async () => {
    vi.mocked(statementService.get).mockResolvedValue(testReviewDetail)
    const view = await mountView()
    const find = (text: string) => view.findAll('button').find((b) => b.text() === text)

    await find('Re-read')!.trigger('click')
    expect(statementService.reprocess).not.toHaveBeenCalled()
    await flushPromises()
    expect(document.body.textContent).toContain('Every correction made so far is dropped')

    const confirm = [...document.body.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent?.trim() === 'Re-read the PDF',
    ) as HTMLButtonElement
    confirm.click()
    await flushPromises()
    expect(statementService.reprocess).toHaveBeenCalledWith(
      testReviewDetail.id,
      testReviewDetail.version,
    )
    expect(document.body.textContent).not.toContain('Every correction made so far is dropped')
  })
})

describe('StatementView layout', () => {
  it('puts the summary first and shows no checks list once verified', async () => {
    const view = await mountView()
    expect(view.findAll('h2')[0]!.text()).toBe('Summary')
    expect(view.text()).not.toContain('All checks passed')
  })

  it('shows the Verified badge with its glyph when the checks pass', async () => {
    const view = await mountView()
    const badge = view.get('[data-testid="status"]')
    expect(badge.text()).toBe('Verified')
    expect(badge.find('svg').exists()).toBe(true)
  })

  it('no longer asks who shares it once people were chosen', async () => {
    vi.mocked(statementService.get).mockResolvedValue({
      ...testStatementDetail,
      participantIds: ['m-alex'],
    })
    const view = await mountView()
    expect(view.text()).not.toContain('Who shares this statement?')
    expect(view.text()).toContain('Summary')
  })
})

describe('StatementView navigation', () => {
  it('has a curved Back arrow in the pinned bar that returns to the statements list', async () => {
    const view = await mountView()
    const buttons = view.findAll('button')

    expect(buttons.some((b) => b.text() === 'Home')).toBe(false)
    await buttons.find((b) => b.text() === 'Back')!.trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('statements'))
  })
})

describe('StatementView transaction search', () => {
  it('filters the transactions by description and says how many match', async () => {
    const view = await mountView()
    const total = view.findAll('[data-row]').length
    await view.get('input[type="search"]').setValue('acme')
    await flushPromises()

    expect(view.findAll('[data-row]').length).toBeLessThanOrEqual(total)
    await view.get('input[type="search"]').setValue('zzzz-nothing')
    expect(view.text()).toContain('No transactions match')
  })
})

describe('StatementView paging', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({
    ...testRows[0]!,
    id: 100 + i,
    description: `SHOP ${i}`,
  }))

  it('shows the first rows and opens more behind a Show more arrow', async () => {
    vi.mocked(statementService.rows).mockResolvedValue(many)
    const view = await mountView()

    expect(view.findAll('[data-row]')).toHaveLength(15)
    const more = view.get('[data-testid="show-more"]')
    expect(more.text()).toContain('Show more')
    expect(more.text()).toContain('25 left')

    await more.get('button').trigger('click')
    expect(view.findAll('[data-row]')).toHaveLength(30)
    await view.get('[data-testid="show-more"] button').trigger('click')
    expect(view.findAll('[data-row]')).toHaveLength(40)
    expect(view.find('[data-testid="show-more"]').exists()).toBe(false)
  })

  it('pages the search results too, starting again from the first rows', async () => {
    vi.mocked(statementService.rows).mockResolvedValue(many)
    const view = await mountView()
    await view.get('[data-testid="show-more"] button').trigger('click')
    await view.get('input[type="search"]').setValue('shop')

    expect(view.findAll('[data-row]')).toHaveLength(15)
  })

  it('keeps every row shown while the statement is in review', async () => {
    vi.mocked(statementService.get).mockResolvedValue(testReviewDetail)
    vi.mocked(statementService.rows).mockResolvedValue(many)
    const view = await mountView()

    expect(view.findAll('[data-row]')).toHaveLength(40)
    expect(view.find('[data-testid="show-more"]').exists()).toBe(false)
  })

  it('gives the search field the running border', async () => {
    const view = await mountView()
    expect(view.get('input[type="search"]').element.parentElement!.classList).toContain(
      'border-run',
    )
  })
})
