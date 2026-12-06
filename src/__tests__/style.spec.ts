import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Read from disk: Vitest blanks CSS imports.
const css = readFileSync(resolve(process.cwd(), 'src/style.css'), 'utf8')
const reducedMotion = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))

describe('style.css', () => {
  it.each([
    '.animate-page-in',
    '.animate-rise-in',
    "[data-slot='skeleton']",
    '.reading-ring',
    '.brand-shine::after',
  ])('turns %s off for people who prefer reduced motion', (selector) => {
    expect(reducedMotion).toContain(selector)
  })

  it('loads no web fonts from other origins', () => {
    expect(css).not.toMatch(/@import\s+url\(\s*['"]?https?:/)
  })
})
