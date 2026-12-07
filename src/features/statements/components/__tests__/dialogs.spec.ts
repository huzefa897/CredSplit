import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import AccountSwitchConfirm from '@/features/statements/components/AccountSwitchConfirm.vue'
import DiscardDialog from '@/features/statements/components/DiscardDialog.vue'
import ReprocessConfirm from '@/features/statements/components/ReprocessConfirm.vue'
import ReplaceDialog from '@/features/statements/components/ReplaceDialog.vue'

const mounted: { unmount(): void }[] = []
afterEach(() => mounted.splice(0).forEach((w) => w.unmount()))

async function show(component: object, props: Record<string, unknown> = {}) {
  const wrapper = mount(component, { props, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

const dialog = () => document.body.querySelector('[role="alertdialog"]')
const button = (text: string) =>
  [...document.body.querySelectorAll('[role="alertdialog"] button')].find((b) =>
    b.textContent?.includes(text),
  ) as HTMLButtonElement | undefined

describe('ReplaceDialog', () => {
  it('says what replacing loses and offers replace, open and cancel', async () => {
    const wrapper = await show(ReplaceDialog, { canReplace: true })
    expect(dialog()!.textContent).toContain('discards its rows, corrections and any assignments')

    button('Replace it')!.click()
    button('Open the existing one')!.click()
    button('Cancel')!.click()
    expect(wrapper.emitted('replace')).toHaveLength(1)
    expect(wrapper.emitted('open')).toHaveLength(1)
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })

  it('offers no replace for a finalised statement', async () => {
    await show(ReplaceDialog, { canReplace: false })
    expect(dialog()!.textContent).toContain('finalised')
    expect(button('Replace it')).toBeUndefined()
    expect(button('Open the existing one')).toBeDefined()
  })

  it('disables replace while it is working', async () => {
    await show(ReplaceDialog, { canReplace: true, busy: true })
    expect(button('Replace it')!.hasAttribute('disabled')).toBe(true)
  })
})

describe('AccountSwitchConfirm', () => {
  it('asks to switch from one account to the other', async () => {
    const wrapper = await show(AccountSwitchConfirm, { current: '1234', next: '5678' })
    expect(dialog()!.textContent).toContain('This group uses account ••1234')
    expect(dialog()!.textContent).toContain('Use ••5678 from now on?')
    button('Use ••5678')!.click()
    button('Cancel')!.click()
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })
})

describe('DiscardDialog', () => {
  it('says what is deleted and confirms or cancels', async () => {
    const wrapper = await show(DiscardDialog)
    expect(dialog()!.textContent).toContain('kept PDF are deleted for good')
    button('Discard statement')!.click()
    button('Cancel')!.click()
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })
})

describe('ReprocessConfirm', () => {
  it('says corrections are dropped and confirms or cancels', async () => {
    const wrapper = await show(ReprocessConfirm)
    expect(dialog()!.textContent).toContain('Every correction made so far is dropped')
    button('Re-read the PDF')!.click()
    button('Cancel')!.click()
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })
})
