import { afterEach, describe, expect, it, vi } from 'vitest'

import { installOverlayScroll } from '@/shared/lib/overlayScroll'

function scroller(scrollHeight: number, clientHeight: number, scrollTop: number) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight })
  Object.defineProperty(el, 'clientHeight', { value: clientHeight })
  Object.defineProperty(el, 'scrollTop', { value: scrollTop })
  el.getBoundingClientRect = () => ({ top: 100, right: 300, height: clientHeight }) as DOMRect
  return el
}

let stop: () => void
afterEach(() => {
  stop?.()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('overlayScroll', () => {
  it('shows a thumb sized to the visible share, placed by scroll position, then fades', () => {
    vi.useFakeTimers()
    stop = installOverlayScroll()
    const el = scroller(1000, 500, 250)
    el.dispatchEvent(new Event('scroll'))
    const thumb = document.querySelector<HTMLElement>('.overlay-thumb')!
    expect(thumb.style.height).toBe('250px')
    expect(thumb.style.transform).toBe('translate(293px, 225px)')
    expect(thumb.style.opacity).toBe('1')
    vi.advanceTimersByTime(1000)
    expect(thumb.style.opacity).toBe('0')
    el.dispatchEvent(new Event('scroll')) // same top: a sideways nudge
    expect(thumb.style.opacity).toBe('0')
  })

  it('stays hidden when nothing overflows, and is never read by screen readers', () => {
    stop = installOverlayScroll()
    scroller(400, 400, 0).dispatchEvent(new Event('scroll'))
    const thumb = document.querySelector<HTMLElement>('.overlay-thumb')!
    expect(thumb.style.opacity).toBe('')
    expect(thumb.getAttribute('aria-hidden')).toBe('true')
  })

  it('removes itself', () => {
    installOverlayScroll()()
    expect(document.querySelector('.overlay-thumb')).toBeNull()
  })
})
