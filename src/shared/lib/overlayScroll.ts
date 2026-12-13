/**
 * A scroll thumb that floats over whatever is scrolling and takes no room.
 * Native scrollbars are hidden app-wide (style.css); this draws one thin thumb
 * while something scrolls and fades it out when it stops. It is only an indicator.
 */
const THUMB_WIDTH = 4
const MIN_THUMB = 24
const EDGE = 3
const HIDE_AFTER_MS = 900

export function installOverlayScroll(doc: Document = document): () => void {
  const thumb = doc.createElement('div')
  thumb.className = 'overlay-thumb'
  thumb.setAttribute('aria-hidden', 'true')
  doc.body.appendChild(thumb)
  let timer: ReturnType<typeof setTimeout> | undefined
  const view = doc.defaultView!
  const lastTop = new WeakMap<object, number>()

  function onScroll(event: Event) {
    const target = event.target
    const root = target === doc
    const el = root ? doc.scrollingElement : target instanceof Element ? target : null
    if (!el) return
    const { scrollHeight, clientHeight, scrollTop } = el
    if (scrollHeight <= clientHeight + 1) return
    // Only vertical movement shows the thumb (a sideways nudge must not flash it).
    const moved = lastTop.get(el) !== scrollTop
    lastTop.set(el, scrollTop)
    if (!moved) return
    const rect = root
      ? { top: 0, right: view.innerWidth, height: view.innerHeight }
      : el.getBoundingClientRect()
    const track = root ? view.innerHeight : clientHeight
    const height = Math.max(MIN_THUMB, (track * clientHeight) / scrollHeight)
    const room = scrollHeight - clientHeight
    const top = rect.top + (scrollTop / room) * (track - height)
    thumb.style.height = `${height}px`
    thumb.style.transform = `translate(${rect.right - THUMB_WIDTH - EDGE}px, ${top}px)`
    thumb.style.opacity = '1'
    clearTimeout(timer)
    timer = setTimeout(() => (thumb.style.opacity = '0'), HIDE_AFTER_MS)
  }

  doc.addEventListener('scroll', onScroll, { capture: true, passive: true })
  return () => {
    doc.removeEventListener('scroll', onScroll, { capture: true })
    clearTimeout(timer)
    thumb.remove()
  }
}
