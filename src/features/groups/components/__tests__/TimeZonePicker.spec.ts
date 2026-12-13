import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import TimeZonePicker from '@/features/groups/components/TimeZonePicker.vue'

const zones = [
  'Africa/Abidjan',
  'America/New_York',
  'Australia/Sydney',
  'Europe/London',
  ...Array.from({ length: 40 }, (_, i) => `Zone/Extra_${i}`),
]

function mountPicker(modelValue = 'Australia/Sydney') {
  return mount(TimeZonePicker, {
    props: {
      id: 'tz',
      zones,
      modelValue,
      'onUpdate:modelValue': (v: string) => void picker.setProps({ modelValue: v }),
    },
  })
}
let picker: ReturnType<typeof mountPicker>

describe('TimeZonePicker', () => {
  it('shows the chosen zone and opens a list on focus', async () => {
    picker = mountPicker()
    const input = picker.get('input')
    expect((input.element as HTMLInputElement).value).toBe('Australia/Sydney')
    expect(picker.find('[role="listbox"]').exists()).toBe(false)

    await input.trigger('focus')
    expect(picker.find('[role="listbox"]').exists()).toBe(true)
  })

  it('opens the list again when typing after a choice closed it', async () => {
    picker = mountPicker()
    const input = picker.get('input')
    await input.trigger('focus')
    await input.trigger('keydown', { key: 'Enter' })
    expect(picker.find('[role="listbox"]').exists()).toBe(false)

    await input.trigger('input', { data: 'L' })
    expect(picker.find('[role="listbox"]').exists()).toBe(true)
  })

  it('filters as you type, by words, ignoring slashes and underscores', async () => {
    picker = mountPicker()
    await picker.get('input').trigger('focus')
    await picker.get('input').setValue('america new york')

    const options = picker.findAll('[role="option"]')
    expect(options.map((o) => o.text())).toEqual(['America/New_York'])
  })

  it('says so when nothing matches', async () => {
    picker = mountPicker()
    await picker.get('input').trigger('focus')
    await picker.get('input').setValue('atlantis')

    expect(picker.text()).toContain('No time zone matches')
  })

  it('shows a page at a time and opens more behind a Show more arrow', async () => {
    picker = mountPicker()
    await picker.get('input').trigger('focus')

    expect(picker.findAll('[role="option"]')).toHaveLength(20)
    const more = picker.get('button')
    expect(more.text()).toContain('Show more')
    expect(more.text()).toContain('24 left')

    await more.trigger('click')
    expect(picker.findAll('[role="option"]')).toHaveLength(40)
    await picker.get('button').trigger('click')
    expect(picker.findAll('[role="option"]')).toHaveLength(44)
    expect(picker.find('button').exists()).toBe(false)
  })

  it('picks a zone with a click and closes', async () => {
    picker = mountPicker()
    await picker.get('input').trigger('focus')
    await picker.get('input').setValue('london')
    await picker.get('[role="option"]').trigger('click')

    expect(picker.emitted('update:modelValue')?.slice(-1)[0]).toEqual(['Europe/London'])
    expect(picker.find('[role="listbox"]').exists()).toBe(false)
  })

  it('picks with the keyboard: arrows move, Enter chooses, Escape closes', async () => {
    picker = mountPicker('Africa/Abidjan')
    const input = picker.get('input')
    await input.trigger('focus')
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'Enter' })

    expect(picker.emitted('update:modelValue')?.slice(-1)[0]).toEqual(['America/New_York'])

    await input.trigger('focus')
    await input.trigger('keydown', { key: 'Escape' })
    expect(picker.find('[role="listbox"]').exists()).toBe(false)
  })

  it('names the highlighted option for assistive technology as the arrows move', async () => {
    picker = mountPicker('Africa/Abidjan')
    const input = picker.get('input')
    await input.trigger('focus')
    await input.trigger('keydown', { key: 'ArrowDown' })

    const active = picker.findAll('[role="option"]')[1]!
    expect(input.attributes('aria-activedescendant')).toBe(active.attributes('id'))
  })

  it('keeps focus in the field when the list itself (its scrollbar) is pressed', async () => {
    picker = mountPicker()
    await picker.get('input').trigger('focus')
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })

    picker.get('[role="listbox"]').element.dispatchEvent(press)

    expect(press.defaultPrevented).toBe(true)
  })
})
