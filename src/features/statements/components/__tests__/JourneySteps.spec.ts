import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import JourneySteps from '@/features/statements/components/JourneySteps.vue'

describe('JourneySteps', () => {
  it('lists Bank, Group, Files, Members, Assign and Complete in order, as an ordered list', () => {
    const steps = mount(JourneySteps, { props: { current: 'group' } })

    expect(steps.find('ol').exists()).toBe(true)
    expect(steps.findAll('li').map((s) => s.get('[data-step-name]').text())).toEqual([
      'Bank',
      'Group',
      'Files',
      'Members',
      'Assign',
      'Complete',
    ])
  })

  it('marks done, current and upcoming steps in words and glyphs, not colour alone', () => {
    const steps = mount(JourneySteps, { props: { current: 'files' } })
    const items = steps.findAll('li')

    expect(items.map((s) => s.attributes('data-state'))).toEqual([
      'done',
      'done',
      'current',
      'upcoming',
      'upcoming',
      'upcoming',
    ])
    expect(items[2]!.attributes('aria-current')).toBe('step')
    expect(items[0]!.text()).toContain('done')
    expect(items[2]!.text()).toContain('now')
    for (const item of items) expect(item.find('svg').exists()).toBe(true)
  })

  it('names the bank that was chosen', () => {
    const steps = mount(JourneySteps, { props: { current: 'group', bank: 'ANZ' } })
    expect(steps.findAll('li')[0]!.text()).toContain('ANZ')
  })
})
