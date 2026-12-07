import { describe, expect, it, vi } from 'vitest'

import { useSwipe } from '@/features/assignments/composables/useSwipe'

function swipe(swiper: ReturnType<typeof useSwipe>, dx: number, dy = 0) {
  swiper.down({ clientX: 200, clientY: 100 })
  swiper.move({ clientX: 200 + dx / 2, clientY: 100 + dy / 2 })
  swiper.move({ clientX: 200 + dx, clientY: 100 + dy })
  swiper.up({ clientX: 200 + dx, clientY: 100 + dy })
}

describe('useSwipe', () => {
  it('calls left and right once the drag is far and sideways enough', () => {
    const left = vi.fn()
    const right = vi.fn()
    const swiper = useSwipe({ left, right })
    swipe(swiper, -150)
    swipe(swiper, 150)
    expect(left).toHaveBeenCalledTimes(1)
    expect(right).toHaveBeenCalledTimes(1)
  })

  it('ignores a short drag, a mostly vertical drag and a tap', () => {
    const left = vi.fn()
    const swiper = useSwipe({ left })
    swipe(swiper, -40)
    swipe(swiper, -150, 140)
    swiper.down({ clientX: 5, clientY: 5 })
    swiper.up({ clientX: 5, clientY: 5 })
    expect(left).not.toHaveBeenCalled()
  })

  it('follows the finger while dragging and settles back afterwards', () => {
    const swiper = useSwipe({})
    swiper.down({ clientX: 200, clientY: 100 })
    swiper.move({ clientX: 120, clientY: 100 })
    expect(swiper.offset.value).toBe(-80)
    expect(swiper.leaning.value).toBe('left')
    swiper.cancel()
    expect(swiper.offset.value).toBe(0)
    expect(swiper.leaning.value).toBeNull()
  })
})
