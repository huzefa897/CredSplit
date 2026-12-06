import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// The design system's contrast rule (docs/design-system.md): text pairs reach 4.5:1 and the
// border of a form control reaches 3:1, in both themes. Read from disk: Vitest blanks CSS.
const css = readFileSync(resolve(process.cwd(), 'src/style.css'), 'utf8')

function tokens(block: string): Record<string, string> {
  const body = css.slice(css.indexOf(block))
  const end = body.indexOf('\n}')
  const out: Record<string, string> = {}
  for (const m of body.slice(0, end).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)) out[m[1]!] = m[2]!
  return out
}

const themes = { light: tokens(':root {'), dark: tokens('.dark {') }

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

const TEXT_PAIRS: [string, string][] = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'card'],
  ['muted-foreground', 'muted'],
  ['text-subtle', 'card'],
  ['primary-foreground', 'primary'],
  ['primary-foreground', 'primary-hover'],
  ['primary', 'card'],
  ['primary', 'background'],
  ['accent-foreground', 'accent'],
  ['destructive-foreground', 'destructive'],
  ['destructive-foreground', 'destructive-hover'],
  ['destructive', 'card'],
  ['destructive', 'destructive-subtle'],
  ['success', 'card'],
  ['warning', 'card'],
  ['brand-foreground', 'brand'],
  ['brand-foreground', 'brand-to'],
  ['destructive-solid-foreground', 'destructive-solid'],
  ['destructive-solid-foreground', 'destructive-solid-hover'],
  ['success-solid-foreground', 'success-solid'],
  ['info-solid-foreground', 'info-solid'],
  ['foreground', 'primary-subtle'],
  ['foreground', 'warning-subtle'],
  ['foreground', 'success-subtle'],
  ['foreground', 'destructive-subtle'],
]

describe.each(Object.entries(themes))('%s theme tokens', (_name, t) => {
  it.each(TEXT_PAIRS)('%s on %s reaches 4.5:1', (fg, bg) => {
    expect(t[fg], `--${fg}`).toBeDefined()
    expect(t[bg], `--${bg}`).toBeDefined()
    expect(contrast(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5)
  })

  it('draws a form control’s border at 3:1 against its surface', () => {
    expect(contrast(t.input!, t.card!)).toBeGreaterThanOrEqual(3)
  })
})
