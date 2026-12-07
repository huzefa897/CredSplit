import { vi } from 'vitest'

// Browser APIs reka-ui relies on that jsdom doesn't implement.

Element.prototype.scrollIntoView ??= function () {}
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.releasePointerCapture ??= function () {}

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Sign-in lands on home, which asks the backend who is signed in: every test gets the /me fake,
// so none can reach the API through it. A test that needs the real one uses vi.unmock.
vi.mock('@/features/auth/services/me.service', () => import('@/test/mocks/meService'))
