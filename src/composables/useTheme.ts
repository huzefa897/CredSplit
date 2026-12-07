import { ref } from 'vue'

export type ThemePreference = 'system' | 'light' | 'dark'

const KEY = 'theme'
const CHOICES: readonly string[] = ['system', 'light', 'dark']

// Shared by every caller: the theme is one setting for the whole page.
const preference = ref<ThemePreference>('system')

function systemIsDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

function apply() {
  const dark = preference.value === 'dark' || (preference.value === 'system' && systemIsDark())
  document.documentElement.classList.toggle('dark', dark)
}

// Storage can be blocked (private windows, site data off): the theme still works for the visit.
function read(): ThemePreference {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved && CHOICES.includes(saved)) return saved as ThemePreference
  } catch {
    // fall through to the system theme
  }
  return 'system'
}

// Called once at startup: restores the saved choice and follows the system while it is "system".
export function initTheme() {
  preference.value = read()
  apply()
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', apply)
}

export function useTheme() {
  function setPreference(next: ThemePreference) {
    preference.value = next
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // not saved; applies until the page closes
    }
    apply()
  }

  return { preference, setPreference }
}
