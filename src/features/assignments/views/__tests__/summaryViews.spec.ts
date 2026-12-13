import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/shared/services/apiError'
import { assignmentService } from '@/features/assignments/services/assignment.service'
import PersonStatementView from '@/features/assignments/views/PersonStatementView.vue'
import StatementSummaryView from '@/features/assignments/views/StatementSummaryView.vue'
import {
  resetAssignmentService,
  testAssignedRows,
  testSummary,
} from '@/test/mocks/assignmentService'
import { resetAuthService, signInAs } from '@/test/mocks/authService'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock(
  '@/features/assignments/services/assignment.service',
  () => import('@/test/mocks/assignmentService'),
)

const mounted: { unmount(): void }[] = []

async function open(component: object, name: string, params: Record<string, string>) {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name, params, force: true })
  const view = mount(component, { global: { plugins: [pinia, router] }, attachTo: document.body })
  mounted.push(view)
  await flushPromises()
  return view
}

afterEach(() => mounted.splice(0).forEach((v) => v.unmount()))
beforeEach(() => {
  resetAuthService()
  resetAssignmentService()
})

describe('StatementSummaryView', () => {
  it('says Complete, names the month and lists each person with their total', async () => {
    const view = await open(StatementSummaryView, 'statement-summary', { id: 's-1' })
    expect(view.get('h1').text()).toBe('Complete')
    expect(view.get('[data-testid=month]').text()).toContain('December 2025')
    const people = view.get('[aria-label=People]').text()
    expect(people).toContain('Alex')
    expect(people).toContain('$60.00')
    expect(people).toContain('Sam')
    expect(view.find('[data-testid=complete]').exists()).toBe(true)
    expect(view.text()).toContain('Payments to the card ($500.00)')
  })

  it('has no stepper, and a pencil that goes back to the assigning', async () => {
    const view = await open(StatementSummaryView, 'statement-summary', { id: 's-1' })
    expect(view.text()).not.toContain('(done)')
    expect(view.find('[aria-label="Journey"], ol').exists()).toBe(false)
    expect(view.get('[data-testid=edit-assignments]').attributes('href')).toBe(
      '/statements/s-1/edit',
    )
  })

  it('shows how the totals match the card: previous balance, payments, spending, closing', async () => {
    const view = await open(StatementSummaryView, 'statement-summary', { id: 's-1' })
    const text = view.get('[data-testid=reconciliation]').text()
    expect(text).toContain('Previous balance')
    expect(text).toContain('Payments')
    expect(text).toContain('Purchases and charges')
    expect(text).toContain('Closing balance')
    expect(text).toContain('$180.00')
  })

  it('leaves the reconciliation out when the statement does not state its balances', async () => {
    vi.mocked(assignmentService.summary).mockResolvedValue({
      ...testSummary,
      openingBalanceCents: null,
      closingBalanceCents: null,
    })
    const view = await open(StatementSummaryView, 'statement-summary', { id: 's-1' })
    expect(view.find('[data-testid=reconciliation]').exists()).toBe(false)
  })

  it('links each person to their own statement', async () => {
    const view = await open(StatementSummaryView, 'statement-summary', { id: 's-1' })
    const link = view.get('[aria-label=People] a')
    expect(link.attributes('href')).toBe('/statements/s-1/people/m-1')
  })

  it('says the totals are not final while transactions are left, with a way back to assigning', async () => {
    vi.mocked(assignmentService.summary).mockResolvedValue({
      ...testSummary,
      complete: false,
      progress: { total: 4, assigned: 3, suggested: 1, skipped: 0, unassigned: 0 },
    })
    const view = await open(StatementSummaryView, 'statement-summary', { id: 's-1' })
    expect(view.get('[data-testid=incomplete]').text()).toContain('1 transaction is not assigned')
    expect(view.get('h1').text()).toBe('December 2025')
    expect(view.find('[data-testid=complete]').exists()).toBe(false)
  })

  it('shows a failed load as an error with a retry, never an empty list', async () => {
    vi.mocked(assignmentService.summary).mockRejectedValueOnce(new ApiError('network', 'down'))
    const view = await open(StatementSummaryView, 'statement-summary', { id: 's-1' })
    expect(view.find('[role=alert]').exists()).toBe(true)
    await view
      .findAll('button')
      .find((b) => b.text() === 'Try again')!
      .trigger('click')
    await flushPromises()
    expect(view.find('[aria-label=People]').exists()).toBe(true)
  })
})

describe('PersonStatementView', () => {
  it('shows the person’s total for the month and only their parts of the transactions', async () => {
    vi.mocked(assignmentService.rows).mockResolvedValue([
      {
        ...testAssignedRows[0]!,
        status: 'assigned',
        shares: [{ memberId: 'm-1', shares: 1, amountCents: 4590 }],
      },
      {
        ...testAssignedRows[1]!,
        status: 'assigned',
        shares: [
          { memberId: 'm-1', shares: 1, amountCents: 7000 },
          { memberId: 'm-2', shares: 1, amountCents: 7000 },
        ],
      },
      {
        ...testAssignedRows[2]!,
        status: 'assigned',
        shares: [{ memberId: 'm-2', shares: 1, amountCents: 450 }],
      },
    ])
    const view = await open(PersonStatementView, 'person-statement', { id: 's-1', memberId: 'm-1' })
    expect(view.get('h1').text()).toBe('Alex')
    expect(view.get('[data-testid=month]').text()).toContain('December 2025')
    expect(view.get('[data-testid=total]').text()).toBe('$60.00')
    const lines = view.get('[aria-label=Transactions]')
    expect(lines.findAll('li')).toHaveLength(2)
    expect(lines.text()).toContain('SHOP 1')
    expect(lines.text()).toContain('$45.90')
    expect(lines.text()).toContain('shared, of $140.00')
    expect(lines.text()).not.toContain('SHOP 3')
  })

  it('says so when the person is not on the statement', async () => {
    const view = await open(PersonStatementView, 'person-statement', { id: 's-1', memberId: 'zz' })
    expect(view.get('[role=alert]').text()).toContain('not on this statement')
  })
})
