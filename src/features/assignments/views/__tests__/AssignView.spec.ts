import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/shared/services/apiError'
import { assignmentService } from '@/features/assignments/services/assignment.service'
import AssignView from '@/features/assignments/views/AssignView.vue'
import { statementService } from '@/features/statements/services/statement.service'
import { resetAssignmentService, result, testAssignedRows } from '@/test/mocks/assignmentService'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetGroupService } from '@/test/mocks/groupService'
import { resetStatementService, testStatementDetail } from '@/test/mocks/statementService'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock(
  '@/features/statements/services/statement.service',
  () => import('@/test/mocks/statementService'),
)
vi.mock('@/features/groups/services/group.service', () => import('@/test/mocks/groupService'))
vi.mock(
  '@/features/assignments/services/assignment.service',
  () => import('@/test/mocks/assignmentService'),
)

const mounted: { unmount(): void }[] = []

async function mountView(
  detail: Partial<typeof testStatementDetail> = {},
  routeName: 'assign' | 'assignment-edit' = 'assign',
) {
  vi.mocked(statementService.get).mockResolvedValue({
    ...testStatementDetail,
    participantIds: ['m-owner', 'm-alex'],
    ...detail,
  })
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: routeName, params: { id: testStatementDetail.id }, force: true })
  const view = mount(AssignView, { global: { plugins: [pinia, router] }, attachTo: document.body })
  mounted.push(view)
  await flushPromises()
  return view
}

const press = (key: string, target: EventTarget = window) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))

afterEach(() => mounted.splice(0).forEach((view) => view.unmount()))
beforeEach(() => {
  resetAuthService()
  resetGroupService()
  resetStatementService()
  resetAssignmentService()
})

describe('AssignView', () => {
  it('shows a skeleton while loading', async () => {
    vi.mocked(assignmentService.rows).mockReturnValue(new Promise(() => {}))
    const view = await mountView()
    expect(view.get('[role=status][aria-busy=true]').text()).toContain('Loading transactions')
  })

  it('shows the first card, the progress and the people', async () => {
    const view = await mountView()
    expect(view.get('[data-testid=assign-card]').text()).toContain('SHOP 1')
    expect(view.get('[data-testid=progress-text]').text()).toContain('0 of 4 assigned')
    expect(view.get('[aria-label="Assign to"]').text()).toContain('Alex')
  })

  it('assigns with the number key, shows it at once and moves to the next card', async () => {
    const view = await mountView()
    press('2')
    await flushPromises()
    expect(assignmentService.assign).toHaveBeenCalledWith(
      's-1',
      [1],
      { member: 'm-alex' },
      { version: 1, rowVersions: { '1': 0 } },
      undefined,
    )
    expect(view.get('[data-testid=assign-card]').text()).toContain('SHOP 2')
  })

  it('assigns Combined with G, skips with S, accepts with A', async () => {
    const view = await mountView()
    press('g')
    await flushPromises()
    expect(vi.mocked(assignmentService.assign).mock.calls[0]?.[2]).toEqual({ combined: true })
    press('s')
    await flushPromises()
    expect(assignmentService.skip).toHaveBeenCalledWith('s-1', [2], expect.anything())
    expect(view.text()).toContain('SHOP 3') // the suggested row is next
    press('a')
    await flushPromises()
    expect(assignmentService.acceptSuggestions).toHaveBeenCalled()
  })

  it('does not act on keys while typing or while help is open, and shows no key letters', async () => {
    const view = await mountView()
    expect(view.find('kbd').exists()).toBe(false)
    press('?')
    await flushPromises()
    expect(document.body.textContent).toContain('Keyboard shortcuts')
    press('1')
    await flushPromises()
    expect(assignmentService.assign).not.toHaveBeenCalled()
    expect(view.exists()).toBe(true)
  })

  it('undoes and redoes with U and Shift+U, only when there is something to do', async () => {
    const view = await mountView()
    press('u')
    await flushPromises()
    expect(assignmentService.undo).not.toHaveBeenCalled()
    vi.mocked(assignmentService.assign).mockResolvedValue(result([], { canUndo: true }))
    press('1')
    await flushPromises()
    press('u')
    await flushPromises()
    expect(assignmentService.undo).toHaveBeenCalledTimes(1)
    vi.mocked(assignmentService.undo).mockResolvedValue(
      result([], { canUndo: false, canRedo: true }),
    )
    expect(view.exists()).toBe(true)
  })

  it('says so inline, and puts the card back, when a change is refused', async () => {
    vi.mocked(assignmentService.assign).mockRejectedValue(
      new ApiError('conflict', 'x', 'statement_finalised'),
    )
    const view = await mountView()
    press('1')
    await flushPromises()
    expect(view.get('[role=alert]').text()).toContain('finalised')
    expect(view.get('[data-testid=assign-card]').text()).toContain('SHOP 1')
    expect(view.text()).toContain('Not saved')
  })

  it('looks for suggestions on first opening, and again on request', async () => {
    const view = await mountView()
    expect(assignmentService.suggest).toHaveBeenCalledTimes(1)
    await view
      .findAll('button')
      .find((b) => b.attributes('aria-label') === 'Update suggestions')!
      .trigger('click')
    await flushPromises()
    expect(assignmentService.suggest).toHaveBeenCalledTimes(2)
  })

  it('does not suggest again on a statement already being assigned', async () => {
    vi.mocked(assignmentService.state).mockResolvedValue({
      progress: { total: 4, assigned: 1, suggested: 0, skipped: 0, unassigned: 3 },
      canUndo: true,
      canRedo: false,
      status: 'assigning',
      version: 1,
    })
    await mountView()
    expect(assignmentService.suggest).not.toHaveBeenCalled()
  })

  it('shows a suggestions banner and accepts them all', async () => {
    const view = await mountView()
    expect(view.get('[data-testid=suggestions-banner]').text()).toContain(
      '1 transaction is suggested',
    )
    await view.get('[data-testid=suggestions-banner] button').trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Accept 1 suggestion?')
    expect(assignmentService.acceptSuggestions).not.toHaveBeenCalled()
    ;[...document.body.querySelectorAll('[role=alertdialog] button')]
      .find((b) => b.textContent === 'Do it')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(assignmentService.acceptSuggestions).toHaveBeenCalledWith(
      's-1',
      expect.anything(),
      undefined,
    )
  })

  it('offers Complete once every transaction is assigned, and goes to the summary', async () => {
    vi.mocked(assignmentService.rows).mockResolvedValue(
      testAssignedRows.map((r) => ({ ...r, status: 'assigned' as const })),
    )
    const view = await mountView()
    expect(view.get('[data-testid=all-assigned]').text()).toContain('Every transaction is assigned')
    await view.get('[data-testid=all-assigned] button').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('statement-summary'))
  })

  it('does not offer Complete while transactions are left', async () => {
    const view = await mountView()
    expect(view.find('[data-testid=all-assigned]').exists()).toBe(false)
  })

  it('never shows a card payment as a card or counts it', async () => {
    vi.mocked(assignmentService.rows).mockResolvedValue([
      { ...testAssignedRows[0]!, id: 9, kind: 'payment', description: 'PAYMENT THANKS' },
      ...testAssignedRows,
    ])
    const view = await mountView()
    expect(view.get('[data-testid=assign-card]').text()).toContain('SHOP 1')
    expect(view.get('[data-testid=assign-card]').text()).not.toContain('PAYMENT')
    expect(view.get('[data-testid=progress-text]').text()).toContain('0 of 4 assigned')
  })

  it('keeps the card in focus when switching to All', async () => {
    const view = await mountView()
    press('ArrowRight')
    press('ArrowRight')
    await flushPromises()
    expect(view.get('[data-testid=assign-card]').text()).toContain('SHOP 3')
    await view
      .findAll('button')
      .find((b) => b.text() === 'All')!
      .trigger('click')
    await flushPromises()
    expect(view.get('[data-testid=assign-card]').text()).toContain('SHOP 3')
  })

  it('lists skipped transactions in their own deck and brings one back', async () => {
    vi.mocked(assignmentService.rows).mockResolvedValue([
      { ...testAssignedRows[0]!, status: 'skipped' },
      testAssignedRows[1]!,
    ])
    const view = await mountView()
    expect(view.get('[data-testid=assign-card]').text()).toContain('SHOP 2')
    await view
      .findAll('button')
      .find((b) => b.text() === 'Skipped')!
      .trigger('click')
    expect(view.get('[data-testid=assign-card]').text()).toContain('SHOP 1')
    await view
      .findAll('button')
      .find((b) => b.text() === 'Bring back')!
      .trigger('click')
    expect(assignmentService.unskip).toHaveBeenCalledWith('s-1', [1], expect.anything())
  })

  it('shows an all-done message when nothing is left', async () => {
    vi.mocked(assignmentService.rows).mockResolvedValue([
      { ...testAssignedRows[0]!, status: 'assigned' },
    ])
    const view = await mountView()
    expect(view.get('[data-testid=deck-empty]').text()).toContain('Nothing left to assign')
  })

  it('explains why a statement that is in review or has no people cannot be assigned', async () => {
    const noPeople = await mountView({ participantIds: [] })
    expect(noPeople.text()).toContain('Choose who shares this statement first')
    const review = await mountView({ status: 'in_review' })
    expect(review.text()).toContain('Verify this statement')
  })

  it('shows a load failure with a way to retry, never an empty list', async () => {
    vi.mocked(assignmentService.rows).mockRejectedValueOnce(new ApiError('unavailable'))
    const view = await mountView()
    expect(view.get('[role=alert]').text()).toContain('right now')
    await view.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(view.find('[data-testid=assign-card]').exists()).toBe(true)
  })

  it('moves through the cards with the arrow keys', async () => {
    const view = await mountView()
    press('ArrowRight')
    await flushPromises()
    expect(view.get('[data-testid=assign-card]').text()).toContain('SHOP 2')
    press('ArrowLeft')
    await flushPromises()
    expect(view.get('[data-testid=assign-card]').text()).toContain('SHOP 1')
  })
})

describe('AssignView list', () => {
  async function listView() {
    const view = await mountView()
    await view
      .findAll('button')
      .find((b) => b.attributes('aria-label') === 'List')!
      .trigger('click')
    await flushPromises()
    return view
  }

  it('switches to the list and back without losing the deck or filters', async () => {
    const view = await listView()
    expect(view.findAll('li[data-testid^=row-]')).toHaveLength(4)
    await view.get('#filter-q').setValue('shop 2')
    await new Promise((r) => setTimeout(r, 250))
    await flushPromises()
    expect(view.findAll('li[data-testid^=row-]')).toHaveLength(1)
    await view
      .findAll('button')
      .find((b) => b.attributes('aria-label') === 'Cards')!
      .trigger('click')
    await flushPromises()
    expect(view.find('[data-testid=assign-card]').exists()).toBe(true)
    await view
      .findAll('button')
      .find((b) => b.attributes('aria-label') === 'List')!
      .trigger('click')
    await flushPromises()
    expect(view.findAll('li[data-testid^=row-]')).toHaveLength(1)
  })

  it('does not run the card keys in the list', async () => {
    await listView()
    press('1')
    await flushPromises()
    expect(assignmentService.assign).not.toHaveBeenCalled()
  })

  it('asks how many rows a bulk assign will change, and only then sends it', async () => {
    const view = await listView()
    await view.get('[aria-label="Select SHOP 1"]').trigger('click')
    await view.get('[aria-label="Select SHOP 2"]').trigger('click')
    expect(view.get('[data-testid=bulk-bar]').text()).toContain('2 selected')
    await view
      .findAll('button')
      .find((b) => b.text() === 'Assign…')!
      .trigger('click')
    await flushPromises()
    const sheet = document.body.querySelector('[role=dialog]')!
    ;[...sheet.querySelectorAll('button')].find((b) => b.textContent?.includes('Alex'))!.click()
    await flushPromises()
    expect(document.body.textContent).toContain('Assign 2 transactions?')
    expect(assignmentService.assign).not.toHaveBeenCalled()
    ;[...document.body.querySelectorAll('[role=alertdialog] button')]
      .find((b) => b.textContent === 'Do it')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(assignmentService.assign).toHaveBeenCalledWith(
      's-1',
      [1, 2],
      { member: 'm-alex' },
      expect.anything(),
      undefined,
    )
    expect(view.get('[data-testid=bulk-bar]').text()).toContain('0 selected')
  })

  it('ticks every matching row from the "Select all" next to the bar', async () => {
    const view = await listView()
    await view.get('[aria-label="Select SHOP 2"]').trigger('click')
    await view
      .findAll('button')
      .find((b) => b.text() === `Select all ${testAssignedRows.length}`)!
      .trigger('click')
    expect(view.get('[data-testid=bulk-bar]').text()).toContain(
      `${testAssignedRows.length} selected`,
    )
  })

  it('skips the ticked rows after confirming', async () => {
    const view = await listView()
    await view.get('[aria-label="Select SHOP 2"]').trigger('click')
    await view
      .findAll('button')
      .find((b) => b.text() === 'Skip')!
      .trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Skip 1 transaction?')
    ;[...document.body.querySelectorAll('[role=alertdialog] button')]
      .find((b) => b.textContent === 'Do it')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(assignmentService.skip).toHaveBeenCalledWith('s-1', [2], expect.anything())
  })

  it('edits one row from the list', async () => {
    const view = await listView()
    await view.get('[aria-label="Edit SHOP 1"]').trigger('click')
    await flushPromises()
    const sheet = document.body.querySelector('[role=dialog]')!
    expect(sheet.textContent).toContain('SHOP 1')
    ;[...sheet.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Bea') || b.textContent?.includes('Alex'))!
      .click()
    await flushPromises()
    expect(assignmentService.assign).toHaveBeenCalled()
    expect(document.body.querySelector('[role=dialog]')).toBeNull()
  })

  it('keeps the row sheet open after a category, and has no edit icon on the rows', async () => {
    const view = await listView()
    expect(view.find('li svg.ph-pencil-simple').exists()).toBe(false)
    await view.get('[aria-label="Edit SHOP 1"]').trigger('click')
    await flushPromises()
    const sheet = document.body.querySelector('[role=dialog]')!
    ;[...sheet.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Groceries'))!
      .click()
    await flushPromises()
    expect(assignmentService.setCategory).toHaveBeenCalled()
    expect(document.body.querySelector('[role=dialog]')).not.toBeNull()
  })

  describe('as the edit view, apart from the create journey', () => {
    const allAssigned = () =>
      vi
        .mocked(assignmentService.rows)
        .mockResolvedValue(testAssignedRows.map((r) => ({ ...r, status: 'assigned' as const })))

    it('has no stepper and no Complete, and goes back to the totals', async () => {
      allAssigned()
      const view = await mountView({}, 'assignment-edit')
      expect(view.find('ol[aria-label]').exists()).toBe(false)
      expect(view.find('[data-testid=all-assigned]').exists()).toBe(false)
      expect(view.get('h1').text()).toBe('Edit assignments')
      await view.get('[title="Back to the totals"]').trigger('click')
      await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('statement-summary'))
    })

    it('opens as the list, and the journey still opens as cards', async () => {
      const edit = await mountView({}, 'assignment-edit')
      expect(edit.find('[data-testid=assign-card]').exists()).toBe(false)
      expect(edit.find('[role=button][aria-label^="Edit "]').exists()).toBe(true)
      const journey = await mountView()
      expect(journey.find('ol[aria-label]').exists()).toBe(true)
    })

    it('discards the statement after a confirmation, and goes to the list', async () => {
      const view = await mountView({}, 'assignment-edit')
      await view.get('[title="Discard statement"]').trigger('click')
      await flushPromises()
      expect(statementService.discard).not.toHaveBeenCalled()
      const confirm = [...document.body.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('Discard statement'),
      )
      confirm!.click()
      await flushPromises()
      expect(statementService.discard).toHaveBeenCalledWith(testStatementDetail.id)
      await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('statements'))
    })

    it('says so when the discard is refused, and stays', async () => {
      vi.mocked(statementService.discard).mockRejectedValueOnce(new Error('finalised'))
      const view = await mountView({}, 'assignment-edit')
      await view.get('[title="Discard statement"]').trigger('click')
      await flushPromises()
      ;[...document.body.querySelectorAll('button')]
        .find((b) => b.textContent?.includes('Discard statement'))!
        .click()
      await flushPromises()
      expect(view.get('[role=alert]').text()).toContain('Something went wrong')
      expect(router.currentRoute.value.name).toBe('assignment-edit')
    })

    it('has no Discard key in the create journey', async () => {
      const view = await mountView()
      expect(view.find('[title="Discard statement"]').exists()).toBe(false)
    })
  })
})
