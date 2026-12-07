import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import GroupForm from '@/features/groups/components/GroupForm.vue'

const props = { submitLabel: 'Create group', initialTimeZone: 'Australia/Sydney' }

describe('GroupForm', () => {
  it('submits the trimmed name and the chosen time zone', async () => {
    const form = mount(GroupForm, { props })
    await form.get('#group-name').setValue('  Flat 12  ')
    await form.get('#group-time-zone').trigger('focus')
    await form.get('#group-time-zone').setValue('europe london')
    await form.get('[role="option"]').trigger('click')
    await form.get('form').trigger('submit')

    expect(form.emitted('submit')).toEqual([[{ name: 'Flat 12', timeZone: 'Europe/London' }]])
  })

  it('starts with the given time zone and name', () => {
    const form = mount(GroupForm, { props: { ...props, initialName: 'Flat' } })

    expect((form.get('#group-name').element as HTMLInputElement).value).toBe('Flat')
    expect((form.get('#group-time-zone').element as HTMLInputElement).value).toBe(
      'Australia/Sydney',
    )
  })

  it("won't submit without a name", () => {
    const form = mount(GroupForm, { props })

    expect(form.get('button[type="submit"]').attributes('disabled')).toBeDefined()
  })

  it('shows the refusal inline and keeps what was typed', async () => {
    const form = mount(GroupForm, { props: { ...props, error: 'Name taken.' } })
    await form.get('#group-name').setValue('Flat')

    expect(form.get('[role="alert"]').text()).toBe('Name taken.')
    expect((form.get('#group-name').element as HTMLInputElement).value).toBe('Flat')
  })

  it('cancels', async () => {
    const form = mount(GroupForm, { props })
    await form.findAll('button')[1]!.trigger('click')

    expect(form.emitted('cancel')).toHaveLength(1)
  })
})
