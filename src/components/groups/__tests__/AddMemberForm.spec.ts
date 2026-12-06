import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import AddMemberForm from '@/components/groups/AddMemberForm.vue'

describe('AddMemberForm', () => {
  it('emits the trimmed name', async () => {
    const form = mount(AddMemberForm)
    await form.get('input').setValue('  Alex ')
    await form.get('form').trigger('submit')

    expect(form.emitted('add')).toEqual([['Alex']])
  })

  it('emits nothing for a blank name', async () => {
    const form = mount(AddMemberForm)
    await form.get('input').setValue('   ')
    await form.get('form').trigger('submit')

    expect(form.emitted('add')).toBeUndefined()
    expect(form.get('button').attributes('disabled')).toBeDefined()
  })

  it('keeps the name until the parent resets it, and shows a refusal', async () => {
    const form = mount(AddMemberForm, { props: { error: 'Already there.' } })
    await form.get('input').setValue('Alex')
    await form.get('form').trigger('submit')

    expect((form.get('input').element as HTMLInputElement).value).toBe('Alex')
    expect(form.get('[role="alert"]').text()).toBe('Already there.')

    form.vm.reset()
    await form.vm.$nextTick()
    expect((form.get('input').element as HTMLInputElement).value).toBe('')
  })
})
