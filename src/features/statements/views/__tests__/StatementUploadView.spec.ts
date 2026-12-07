import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import router from '@/router'
import { ApiError } from '@/shared/services/apiError'
import { statementService } from '@/features/statements/services/statement.service'
import { resetAuthService, signInAs } from '@/test/mocks/authService'
import { resetStatementService } from '@/test/mocks/statementService'
import StatementUploadView from '@/features/statements/views/StatementUploadView.vue'

vi.mock('@/features/auth/services/auth.service', () => import('@/test/mocks/authService'))
vi.mock(
  '@/features/statements/services/statement.service',
  () => import('@/test/mocks/statementService'),
)

const mounted: { unmount(): void }[] = []

async function mountView() {
  signInAs()
  const pinia = createPinia()
  setActivePinia(pinia)
  await router.push({ name: 'create-files', params: { id: 'g-1' }, force: true })
  const view = mount(StatementUploadView, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  mounted.push(view)
  await flushPromises()
  return view
}

const pdf = () => new File(['%PDF-1.4'], 'december.pdf', { type: 'application/pdf' })

async function choose(view: Awaited<ReturnType<typeof mountView>>) {
  const input = view.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [pdf()], configurable: true })
  await input.trigger('change')
  await flushPromises()
}

afterEach(() => mounted.splice(0).forEach((view) => view.unmount()))
beforeEach(() => {
  resetAuthService()
  resetStatementService()
})

describe('StatementUploadView', () => {
  it('uploads the chosen file and opens the statement', async () => {
    const view = await mountView()
    await choose(view)
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('statement'), {
      timeout: 4000,
    })

    expect(statementService.upload).toHaveBeenCalledTimes(1)
    expect(vi.mocked(statementService.upload).mock.calls[0]?.[0]).toBe('g-1')
    expect(router.currentRoute.value.name).toBe('statement')
  })

  it('shows a refusal inline and stays on the page', async () => {
    vi.mocked(statementService.upload).mockRejectedValueOnce(
      new ApiError('invalid-request', 'x', 'not_pdf'),
    )
    const view = await mountView()
    await choose(view)

    expect(view.get('[role="alert"]').text()).toMatch(/PDF/i)
    expect(router.currentRoute.value.name).toBe('create-files')
  })

  it('offers the existing statement when the file was uploaded before', async () => {
    vi.mocked(statementService.upload).mockRejectedValueOnce(
      new ApiError('conflict', 'x', 'duplicate_file', {}, { statementId: 's-9' }),
    )
    const view = await mountView()
    await choose(view)
    await view
      .findAll('button')
      .find((b) => b.text() === 'Open the existing statement')!
      .trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.params.id).toBe('s-9'))
  })
})

describe('StatementUploadView reading card', () => {
  it('shows the reading card, not a skeleton, while the statement is read', async () => {
    vi.mocked(statementService.upload).mockReturnValue(new Promise(() => {}))
    const view = await mountView()
    await choose(view)

    const card = document.body.querySelector('[role="status"]')!
    expect(card.textContent).toContain('Reading your statement')
    expect(card.textContent).toContain('This takes a few seconds.')
    expect(card.querySelector('[data-state="current"]')!.textContent).toContain('Uploading')
    expect(view.get('input[type="file"]').attributes('disabled')).toBeDefined()
  })

  it('turns a failed read into an alert with Retry that sends the same file again', async () => {
    vi.mocked(statementService.upload).mockRejectedValueOnce(new ApiError('network'))
    const view = await mountView()
    await choose(view)

    const alert = view.get('[role="alert"]')
    expect(alert.text()).toContain("Couldn't reach the server")

    await alert.get('button').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('statement'), {
      timeout: 4000,
    })
    expect(statementService.upload).toHaveBeenCalledTimes(2)
    expect(vi.mocked(statementService.upload).mock.calls[1]?.[1].file).toBe(
      vi.mocked(statementService.upload).mock.calls[0]?.[1].file,
    )
  })

  it('keeps the answer to a question when Retry sends the file again', async () => {
    vi.mocked(statementService.upload)
      .mockRejectedValueOnce(
        new ApiError('conflict', 'x', 'same_period', {}, { statementId: 's-9', canReplace: true }),
      )
      .mockRejectedValueOnce(new ApiError('network'))
    const view = await mountView()
    await choose(view)
    // The question is a dialog rendered in a portal on the body, not inside the view.
    const replace = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Replace it',
    )!
    replace.click()
    await flushPromises()

    await view.get('[role="alert"] button').trigger('click')
    await vi.waitFor(() => expect(statementService.upload).toHaveBeenCalledTimes(3))
    expect(vi.mocked(statementService.upload).mock.calls[2]?.[1]).toMatchObject({
      replaces: 's-9',
    })
  })

  it('offers no Retry for a file that was refused, only another file', async () => {
    vi.mocked(statementService.upload).mockRejectedValueOnce(
      new ApiError('invalid-request', 'x', 'not_pdf'),
    )
    const view = await mountView()
    await choose(view)

    expect(view.get('[role="alert"]').find('button').exists()).toBe(false)
    expect(view.find('input[type="file"]').exists()).toBe(true)
  })
})

describe('StatementUploadView journey', () => {
  it('is the files step, with the PDF and CSV boxes side by side', async () => {
    const view = await mountView()

    expect(view.get('[data-state="current"]').text()).toContain('Files')
    const boxes = view.get('[data-testid="file-boxes"]')
    expect(boxes.find('[data-testid="dropzone"]').exists()).toBe(true)
    expect(boxes.get('[data-testid="csv-box"]').text()).toContain('Coming soon')
  })

  it('shows the reading card in a modal over the page while the file is read', async () => {
    vi.mocked(statementService.upload).mockReturnValue(new Promise(() => {}))
    const view = await mountView()
    await choose(view)

    const overlay = document.body.querySelector('[data-testid="reading-modal"]')!
    expect(overlay.className).toContain('inset-0')
    expect(overlay.querySelector('[role="status"]')!.textContent).toContain(
      'Reading your statement',
    )
    expect(view.find('[data-testid="reading-modal"]').exists()).toBe(false)
  })

  it('can go back to the group step', async () => {
    // Arrived from the group step, as in the journey: Back follows the history to it.
    await router.push({ name: 'create-group', query: { bank: 'anz' }, force: true })
    const view = await mountView()
    await view
      .findAll('button')
      .find((b) => b.text() === 'Back')!
      .trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('create-group'))
  })
})

describe('StatementUploadView fast read', () => {
  it('shows every step done before it opens the statement, even when the answer is instant', async () => {
    const view = await mountView()
    await choose(view)

    // The answer is already in, but the card is still up while the steps finish.
    expect(router.currentRoute.value.name).toBe('create-files')
    expect(document.body.querySelector('[data-testid="reading-modal"]')).not.toBeNull()

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('statement'), {
      timeout: 4000,
    })
  })
})
