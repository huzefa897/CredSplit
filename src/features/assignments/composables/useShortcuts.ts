import { onBeforeUnmount, onMounted, type Ref } from 'vue'

export interface ShortcutActions {
  // 1 to 9: the nth participant, alone.
  member?: (index: number) => void
  combined?: () => void
  skip?: () => void
  category?: () => void
  accept?: () => void
  undo?: () => void
  redo?: () => void
  previous?: () => void
  next?: () => void
  help?: () => void
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

// Keyboard shortcuts for the screen. Off while typing in a field, while a dialog is open
// (`enabled` false) and for keys pressed with Ctrl, Cmd or Alt, which are the browser's.
export function useShortcuts(actions: ShortcutActions, enabled: Ref<boolean>) {
  function onKeydown(event: KeyboardEvent) {
    if (!enabled.value || event.ctrlKey || event.metaKey || event.altKey) return
    if (isTyping(event.target)) return
    const key = event.key
    let handled = true
    if (/^[1-9]$/.test(key)) actions.member?.(Number(key) - 1)
    else if (key === 'g' || key === 'G') actions.combined?.()
    else if (key === 's' || key === 'S') actions.skip?.()
    else if (key === 'c' || key === 'C') actions.category?.()
    else if (key === 'a' || key === 'A') actions.accept?.()
    else if (key === 'U') actions.redo?.()
    else if (key === 'u') actions.undo?.()
    else if (key === 'ArrowLeft') actions.previous?.()
    else if (key === 'ArrowRight') actions.next?.()
    else if (key === '?') actions.help?.()
    else handled = false
    if (handled) event.preventDefault()
  }
  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
