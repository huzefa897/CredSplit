import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import ConfirmDialog from '@/shared/components/common/ConfirmDialog.vue'

const mounted: { unmount(): void }[] = []
afterEach(() => mounted.splice(0).forEach((w) => w.unmount()))

async function mountDialog(props = {}) {
  const wrapper = mount(ConfirmDialog, {
    props: {
      open: true,
      title: 'Delete Alex?',
      description: 'This cannot be undone.',
      confirmLabel: 'Delete member',
      ...props,
    },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

const button = (text: string) =>
  [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)

describe('ConfirmDialog', () => {
  it('asks with a title and a description in an alert dialog', async () => {
    await mountDialog()
    const dialog = document.body.querySelector('[role="alertdialog"]')!

    expect(dialog.textContent).toContain('Delete Alex?')
    expect(dialog.textContent).toContain('This cannot be undone.')
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy()
  })

  it('shows nothing while closed', async () => {
    await mountDialog({ open: false })
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull()
  })

  it('confirms with the named action and cancels with Cancel', async () => {
    const wrapper = await mountDialog()
    button('Delete member')!.click()
    expect(wrapper.emitted('confirm')).toHaveLength(1)

    button('Cancel')!.click()
    expect(wrapper.emitted('update:open')?.slice(-1)[0]).toEqual([false])
  })

  it('draws a destructive confirm in red and disables it while busy', async () => {
    await mountDialog({ destructive: true, busy: true })
    const confirm = button('Delete member')!

    expect(confirm.className).toContain('bg-destructive')
    expect(confirm.hasAttribute('disabled')).toBe(true)
  })

  it('is a bottom sheet on a phone and a centred dialog from md up', async () => {
    await mountDialog()
    const content = document.body.querySelector('[role="alertdialog"]')!.className

    expect(content).toContain('bottom-0')
    expect(content).toContain('md:top-1/2')
  })

  it('can be closed with Escape, but not while the change is running', async () => {
    const idle = await mountDialog()
    const escape = () =>
      document.body
        .querySelector('[role="alertdialog"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    escape()
    await flushPromises()
    expect(idle.emitted('update:open')?.slice(-1)[0]).toEqual([false])
    idle.unmount()

    const busy = await mountDialog({ busy: true })
    escape()
    await flushPromises()
    expect(busy.emitted('update:open')).toBeUndefined()
  })
})
