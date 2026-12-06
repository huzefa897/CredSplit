import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import AccountSwitchConfirm from '@/components/statements/AccountSwitchConfirm.vue'
import DiscardDialog from '@/components/statements/DiscardDialog.vue'
import ReprocessConfirm from '@/components/statements/ReprocessConfirm.vue'
import ReplaceDialog from '@/components/statements/ReplaceDialog.vue'

const button = (wrapper: ReturnType<typeof mount>, text: string) =>
  wrapper.findAll('button').find((b) => b.text().includes(text))

describe('ReplaceDialog', () => {
  it('says what replacing loses and offers replace, open and cancel', async () => {
    const wrapper = mount(ReplaceDialog, { props: { canReplace: true } })
    expect(wrapper.text()).toContain('discards its rows, corrections and any assignments')

    await button(wrapper, 'Replace it')!.trigger('click')
    await button(wrapper, 'Open the existing one')!.trigger('click')
    await button(wrapper, 'Cancel')!.trigger('click')
    expect(Object.keys(wrapper.emitted())).toEqual(
      expect.arrayContaining(['replace', 'open', 'cancel']),
    )
  })

  it('offers no replace for a finalised statement', () => {
    const wrapper = mount(ReplaceDialog, { props: { canReplace: false } })
    expect(wrapper.text()).toContain('finalised')
    expect(button(wrapper, 'Replace it')).toBeUndefined()
  })

  it('disables replace while it is working', () => {
    const wrapper = mount(ReplaceDialog, { props: { canReplace: true, busy: true } })
    expect(button(wrapper, 'Replace it')!.attributes('disabled')).toBeDefined()
  })
})

describe('AccountSwitchConfirm', () => {
  it('asks to switch from one account to the other', async () => {
    const wrapper = mount(AccountSwitchConfirm, { props: { current: '1234', next: '5678' } })
    expect(wrapper.text()).toContain('This group uses account ••1234')
    expect(wrapper.text()).toContain('Use ••5678 from now on?')
    await button(wrapper, 'Use ••5678')!.trigger('click')
    await button(wrapper, 'Cancel')!.trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })
})

describe('DiscardDialog', () => {
  it('says what is deleted and confirms or cancels', async () => {
    const wrapper = mount(DiscardDialog)
    expect(wrapper.text()).toContain('kept PDF are deleted for good')
    await button(wrapper, 'Discard statement')!.trigger('click')
    await button(wrapper, 'Cancel')!.trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })
})

describe('ReprocessConfirm', () => {
  it('says corrections are dropped and confirms or cancels', async () => {
    const wrapper = mount(ReprocessConfirm)
    expect(wrapper.text()).toContain('Every correction made so far is dropped')
    await button(wrapper, 'Re-read the PDF')!.trigger('click')
    await button(wrapper, 'Cancel')!.trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })
})
