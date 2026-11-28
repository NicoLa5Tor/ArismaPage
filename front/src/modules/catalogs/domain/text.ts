/** One visual line of text on a page. x, w and s are shares of the page width; y and h shares of its height. */
export type TextLine = {
  t: string
  x: number
  y: number
  w: number
  h: number
  /** Font size, as a share of the page width. */
  s: number
  b?: 0 | 1
  c?: string
  f?: string
  /** Rotation in degrees, when the line is not horizontal. */
  r?: number
}

export type PageText = { n: number; lines: TextLine[] }
export type CatalogText = { slug: string; pages: PageText[] }
/** The plain text of every page, in order, for searching. */
export type SearchIndex = { slug: string; pages: string[] }
export type SearchHit = { page: number; snippet: string; matches: number }

/**
 * Lower case without accents, one character for each character of the original, so a position found in the folded text
 * is the same position in the real one.
 */
export const fold = (text: string) => text.replace(/[^\u0000-\u007f]/g, (char) => char.normalize("NFD")[0] ?? char).toLowerCase()

/** The words of a query, folded; empty words dropped. */
export const termsOf = (query: string) => fold(query).split(/\s+/).filter(Boolean)

/** Pages whose text contains every word of the query (in any order), best first: more matches, then earlier pages. */
export function searchPages(pages: string[], query: string, limit = 60): SearchHit[] {
  const terms = termsOf(query)
  if (!terms.length || terms.join("").length < 2) return []
  const hits: SearchHit[] = []
  pages.forEach((text, at) => {
    const folded = fold(text)
    let matches = 0
    for (const term of terms) {
      const count = folded.split(term).length - 1
      if (!count) return
      matches += count
    }
    const first = folded.indexOf(terms[0])
    const from = Math.max(0, first - 40)
    const to = Math.min(text.length, first + terms[0].length + 70)
    hits.push({ page: at + 1, matches, snippet: `${from > 0 ? "…" : ""}${text.slice(from, to).trim()}${to < text.length ? "…" : ""}` })
  })
  return hits.sort((a, b) => b.matches - a.matches || a.page - b.page).slice(0, limit)
}

/** Character ranges of `text` that match any of the (folded) terms, merged and in order. */
export function matchRanges(text: string, terms: string[]): [number, number][] {
  if (!terms.length) return []
  const folded = fold(text)
  const found: [number, number][] = []
  for (const term of terms) {
    if (term.length < 2) continue
    let from = folded.indexOf(term)
    while (from >= 0) {
      found.push([from, from + term.length])
      from = folded.indexOf(term, from + term.length)
    }
  }
  found.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const range of found) {
    const last = merged[merged.length - 1]
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([range[0], range[1]])
  }
  return merged
}
