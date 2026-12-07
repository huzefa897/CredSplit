import { parseCents } from '@/shared/utils/money'

export interface LineSuggestion {
  date: string
  description: string
  amountCents: number | null
  balanceCents: number | null
}

const FIGURE = /(?<![\d.,])-?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}(?!\d)(?:\s*CR)?/gi

// A first guess at a row from the PDF's own text for one line ("04/12/2025 02/12/2025 9001 ACME
// 45.90 1,045.90"), to save typing. It is only a suggestion: the person checks it, and the
// backend checks the row against this very text.
export function suggestFromLine(text: string): LineSuggestion {
  const words = text.trim().split(/\s+/)
  const first = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(words[0] ?? '')
  const date = first ? `${first[3]}-${first[2]}-${first[1]}` : ''
  const figures = [...text.matchAll(FIGURE)]
  const [amount, balance] = figures.slice(-2)
  // "date date card DESCRIPTION… amount balance": drop the dates, the card and the figures.
  const lead = /^\d{2}\/\d{2}\/\d{4}$/.test(words[1] ?? '') ? 3 : 1
  const firstFigure = amount?.index ?? text.length
  const described = text.slice(0, firstFigure).trim().split(/\s+/).slice(lead).join(' ')
  return {
    date,
    description: date ? described : '',
    amountCents: amount ? parseCents(amount[0]) : null,
    balanceCents: balance ? parseCents(balance[0]) : null,
  }
}
