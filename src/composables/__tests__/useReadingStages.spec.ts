import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref, type Ref } from 'vue'

import { READING_STAGES, useReadingStages } from '@/composables/useReadingStages'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function setup() {
  const active = ref(false)
  const read: { stage: Ref<number> } = { stage: ref(0) }
  const wrapper = mount(
    defineComponent({
      setup() {
        read.stage = useReadingStages(active, 1000).stage
        return () => null
      },
    }),
  )
  return { active, stage: () => read.stage.value, wrapper }
}

describe('useReadingStages', () => {
  it('names the four stages in order', () => {
    expect(READING_STAGES).toEqual([
      'Uploading',
      'Reading pages',
      'Checking totals',
      'Verifying rows',
    ])
  })

  it('starts at the first stage and moves on while a read is in progress', async () => {
    const { active, stage } = setup()
    active.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(stage()).toBe(0)

    await vi.advanceTimersByTimeAsync(1000)
    expect(stage()).toBe(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(stage()).toBe(2)
  })

  it('waits on the last stage until the read answers, never finishing early', async () => {
    const { active, stage } = setup()
    active.value = true
    await vi.advanceTimersByTimeAsync(10_000)

    expect(stage()).toBe(READING_STAGES.length - 1)
  })

  it('starts over for the next read', async () => {
    const { active, stage } = setup()
    active.value = true
    await vi.advanceTimersByTimeAsync(3000)
    active.value = false
    await vi.advanceTimersByTimeAsync(0)
    active.value = true
    await vi.advanceTimersByTimeAsync(0)

    expect(stage()).toBe(0)
  })

  it('stops its timer when the read ends or the screen closes', async () => {
    const { active, wrapper } = setup()
    active.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.getTimerCount()).toBe(1)

    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
