import { beforeEach, describe, expect, it, vi } from 'vitest'

import { initTheme, useTheme } from '@/shared/composables/useTheme'

let systemDark = false
let listeners: (() => void)[] = []

beforeEach(() => {
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  systemDark = false
  listeners = []
  window.matchMedia = vi.fn().mockImplementation(() => ({
    get matches() {
      return systemDark
    },
    addEventListener: (_: string, fn: () => void) => listeners.push(fn),
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
})

describe('theme', () => {
  it('follows the system by default', () => {
    systemDark = true
    initTheme()
    expect(useTheme().preference.value).toBe('system')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('switches with the system while the preference is system', () => {
    initTheme()
    expect(document.documentElement.classList.contains('dark')).toBe(false)

    systemDark = true
    listeners.forEach((fn) => fn())
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('keeps a chosen theme, saves it and restores it next time', () => {
    initTheme()
    useTheme().setPreference('dark')

    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem('theme')).toBe('dark')

    document.documentElement.classList.remove('dark')
    initTheme()
    expect(useTheme().preference.value).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    useTheme().setPreference('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('ignores a saved value it does not know and works without storage', () => {
    localStorage.setItem('theme', 'neon')
    initTheme()
    expect(useTheme().preference.value).toBe('system')

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => useTheme().setPreference('dark')).not.toThrow()
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    vi.restoreAllMocks()
  })
})
