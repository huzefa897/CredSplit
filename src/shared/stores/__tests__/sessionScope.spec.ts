import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'

import { createSessionScope } from '@/shared/stores/sessionScope'

function make() {
  const user = ref<string | null>('a')
  const clear = vi.fn()
  const scope = createSessionScope(() => user.value, clear)
  return { user, clear, scope }
}

describe('createSessionScope', () => {
  it('keeps a ticket live until the scope is invalidated', () => {
    const { scope } = make()
    const live = scope.begin()
    expect(live()).toBe(true)
    scope.invalidate()
    expect(live()).toBe(false)
    expect(scope.begin()()).toBe(true)
  })

  it('lets the latest call with a key win', () => {
    const { scope } = make()
    const first = scope.begin('group')
    const second = scope.begin('group')
    expect(first()).toBe(false)
    expect(second()).toBe(true)
  })

  it('keeps different keys and keyless tickets independent', () => {
    const { scope } = make()
    const group = scope.begin('group')
    const cards = scope.begin('cards')
    const write = scope.begin()
    scope.begin('group')
    expect(group()).toBe(false)
    expect(cards()).toBe(true)
    expect(write()).toBe(true)
  })

  it('invalidates keyed tickets too', () => {
    const { scope } = make()
    const live = scope.begin('group')
    scope.invalidate()
    expect(live()).toBe(false)
  })

  it('clears the store when the person changes, and only then', async () => {
    const { user, clear } = make()
    user.value = 'a'
    await nextTick()
    expect(clear).not.toHaveBeenCalled()
    user.value = null
    expect(clear).toHaveBeenCalledTimes(1)
    user.value = 'b'
    expect(clear).toHaveBeenCalledTimes(2)
  })
})
