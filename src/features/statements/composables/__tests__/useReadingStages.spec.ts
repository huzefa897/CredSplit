import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref, type Ref } from 'vue'

import {
  READING_STAGES,
  useReadingStages,
} from '@/features/statements/composables/useReadingStages'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function setup() {
  const active = ref(false)
  const read: { stage: Ref<number>; finish: () => Promise<void> } = {
    stage: ref(0),
    finish: async () => {},
  }
  const wrapper = mount(
    defineComponent({
      setup() {
        const reading = useReadingStages(active, 1000)
        read.stage = reading.stage
        read.finish = reading.finish
        return () => null
      },
    }),
  )
  return { active, stage: () => read.stage.value, finish: () => read.finish(), wrapper }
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

describe('useReadingStages finish', () => {
  it('runs the rest of the stages to the end when the answer comes early', async () => {
    const { active, stage, finish } = setup()
    active.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(stage()).toBe(0)

    let done = false
    void finish().then(() => (done = true))
    await vi.advanceTimersByTimeAsync(0)
    expect(done).toBe(false)

    await vi.advanceTimersByTimeAsync(2000)
    expect(stage()).toBe(READING_STAGES.length)
    expect(done).toBe(true)
  })

  it('needs only the last step when the read was already on the last stage, and is safe to repeat', async () => {
    const { active, stage, finish } = setup()
    active.value = true
    await vi.advanceTimersByTimeAsync(10_000)
    expect(stage()).toBe(READING_STAGES.length - 1)

    const first = finish()
    await vi.advanceTimersByTimeAsync(1000)
    await first
    expect(stage()).toBe(READING_STAGES.length)

    const again = finish()
    await vi.advanceTimersByTimeAsync(10)
    await again
    expect(stage()).toBe(READING_STAGES.length)
  })
})
