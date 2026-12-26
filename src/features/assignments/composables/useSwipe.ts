import { computed, ref } from 'vue'

interface PointerLike {
  clientX: number
  clientY: number
  pointerId?: number
  currentTarget?: EventTarget | null
}

const THRESHOLD = 90

// Swipe a card sideways: left and right each call a handler once the finger has moved far enough
// and mostly sideways (a vertical drag is a scroll and is left alone). `offset` is how far the
// card is dragged, for a visual nudge. Every swipe has a button too; this is only a shortcut.
export function useSwipe(handlers: { left?: () => void; right?: () => void }) {
  const offset = ref(0)
  const dragging = ref(false)
  let startX = 0
  let startY = 0
  let sideways = false

  function down(event: PointerLike) {
    startX = event.clientX
    startY = event.clientY
    sideways = false
    dragging.value = true
  }

  function move(event: PointerLike) {
    if (!dragging.value) return
    const dx = event.clientX - startX
    const dy = event.clientY - startY
    if (!sideways && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      sideways = true
      // Hold the pointer only now: capturing on press would send a tap's click to the card
      // instead of the button under the finger.
      ;(event.currentTarget as Element | null)?.setPointerCapture?.(event.pointerId ?? 0)
    }
    offset.value = sideways ? dx : 0
  }

  function up(event: PointerLike) {
    if (!dragging.value) return
    const dx = event.clientX - startX
    const wasSideways = sideways
    if (wasSideways) {
      ;(event.currentTarget as Element | null)?.releasePointerCapture?.(event.pointerId ?? 0)
    }
    cancel()
    if (!wasSideways || Math.abs(dx) < THRESHOLD) return
    if (dx < 0) handlers.left?.()
    else handlers.right?.()
  }

  function cancel() {
    dragging.value = false
    sideways = false
    offset.value = 0
  }

  // The direction the card is being dragged toward, once it counts.
  const leaning = computed(() =>
    Math.abs(offset.value) < THRESHOLD / 2 ? null : offset.value < 0 ? 'left' : 'right',
  )

  return { offset, dragging, leaning, down, move, up, cancel }
}
