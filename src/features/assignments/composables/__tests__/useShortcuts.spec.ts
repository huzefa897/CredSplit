import { mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'

import { useShortcuts, type ShortcutActions } from '@/features/assignments/composables/useShortcuts'

function mountWith(actions: ShortcutActions, enabled = true) {
  const on = ref(enabled)
  const wrapper = mount(
    defineComponent({
      setup() {
        useShortcuts(actions, on)
        return () => null
      },
    }),
    { attachTo: document.body },
  )
  return { wrapper, on }
}

const press = (key: string, init: KeyboardEventInit = {}, target: EventTarget = window) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }))

describe('useShortcuts', () => {
  it('maps keys to actions', () => {
    const a = {
      member: vi.fn(),
      combined: vi.fn(),
      skip: vi.fn(),
      category: vi.fn(),
      accept: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn(),
      previous: vi.fn(),
      next: vi.fn(),
      help: vi.fn(),
    }
    const { wrapper } = mountWith(a)
    press('1')
    press('9')
    for (const key of ['g', 's', 'c', 'a', 'u', 'U', 'ArrowLeft', 'ArrowRight', '?']) press(key)
    expect(a.member.mock.calls).toEqual([[0], [8]])
    for (const name of [
      'combined',
      'skip',
      'category',
      'accept',
      'undo',
      'redo',
      'previous',
      'next',
      'help',
    ] as const) {
      expect(a[name]).toHaveBeenCalledTimes(1)
    }
    wrapper.unmount()
  })

  it('does nothing while typing in a field', () => {
    const skip = vi.fn()
    const { wrapper } = mountWith({ skip })
    const input = document.createElement('input')
    document.body.append(input)
    press('s', {}, input)
    expect(skip).not.toHaveBeenCalled()
    input.remove()
    wrapper.unmount()
  })

  it('leaves the browser’s own shortcuts alone and obeys `enabled`', () => {
    const skip = vi.fn()
    const { wrapper, on } = mountWith({ skip })
    press('s', { ctrlKey: true })
    press('s', { metaKey: true })
    on.value = false
    press('s')
    expect(skip).not.toHaveBeenCalled()
    on.value = true
    press('s')
    expect(skip).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('stops listening when the screen goes away', () => {
    const skip = vi.fn()
    const { wrapper } = mountWith({ skip })
    wrapper.unmount()
    press('s')
    expect(skip).not.toHaveBeenCalled()
  })
})
