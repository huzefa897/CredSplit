import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import StatementReadingCard from '@/features/statements/components/StatementReadingCard.vue'

describe('StatementReadingCard', () => {
  it('announces itself politely with the title and subtitle', () => {
    const card = mount(StatementReadingCard, { props: { stage: 0 } })
    const region = card.get('[role="status"]')

    expect(region.attributes('aria-live')).toBe('polite')
    expect(region.text()).toContain('Reading your statement')
    expect(region.text()).toContain('This takes a few seconds.')
  })

  it('lists the four stages, each with a glyph and a word', () => {
    const card = mount(StatementReadingCard, { props: { stage: 1 } })
    const stages = card.findAll('li')

    expect(stages.map((s) => s.get('[data-stage-name]').text())).toEqual([
      'Uploading',
      'Reading pages',
      'Checking totals',
      'Verifying rows',
    ])
    for (const stage of stages) expect(stage.find('svg').exists()).toBe(true)
  })

  it('marks done, in progress and waiting stages in words, not only by look', () => {
    const card = mount(StatementReadingCard, { props: { stage: 1 } })
    const states = card.findAll('li').map((s) => s.attributes('data-state'))

    expect(states).toEqual(['done', 'current', 'pending', 'pending'])
    const texts = card.findAll('li').map((s) => s.text())
    expect(texts[0]).toContain('done')
    expect(texts[1]).toContain('in progress')
    expect(texts[2]).toContain('waiting')
  })

  it.each([
    [0, '0%'],
    [1, '25%'],
    [2, '50%'],
    [3, '75%'],
    [4, '100%'],
  ])('shows stage %i as %s, a quarter for each finished stage', (stage, text) => {
    const card = mount(StatementReadingCard, { props: { stage } })
    expect(card.get('[data-percent]').text()).toBe(text)
    expect(card.get('[data-percent]').classes()).toContain('font-mono')
  })

  it('draws the ring with the primary colour on the border track', () => {
    const card = mount(StatementReadingCard, { props: { stage: 2 } })
    const [track, arc] = card.findAll('circle')

    expect(track!.classes()).toContain('stroke-border')
    expect(arc!.classes()).toContain('stroke-brand')
    expect(arc!.classes()).toContain('reading-ring')
  })

  it('turns a failed read into an inline alert with Retry, replacing the card', async () => {
    const card = mount(StatementReadingCard, {
      props: { stage: 2, error: 'This PDF could not be read.' },
    })

    expect(card.find('[role="status"]').exists()).toBe(false)
    expect(card.get('[role="alert"]').text()).toContain('This PDF could not be read.')

    await card.get('[role="alert"] button').trigger('click')
    expect(card.emitted('retry')).toHaveLength(1)
  })

  it('hides the Retry button when there is nothing to retry', () => {
    const card = mount(StatementReadingCard, {
      props: { stage: 0, error: 'Too big.', retryable: false },
    })
    expect(card.find('[role="alert"] button').exists()).toBe(false)
  })
})

describe('StatementReadingCard when the read is complete', () => {
  it('shows every stage done and none in progress', () => {
    const card = mount(StatementReadingCard, { props: { stage: 4 } })

    expect(card.findAll('li').map((s) => s.attributes('data-state'))).toEqual([
      'done',
      'done',
      'done',
      'done',
    ])
  })
})
