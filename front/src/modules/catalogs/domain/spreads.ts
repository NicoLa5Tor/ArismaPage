/** What the book shows at once: a left and a right page (1 based), or nothing on a side. */
export type Spread = { left: number | null; right: number | null }

export type Direction = 1 | -1

/**
 * The spreads of a book. Open, the cover sits alone on the right, the rest go in pairs and an even count of pages leaves
 * the back cover alone on the left. Single, every page is its own spread.
 */
export function buildSpreads(pages: number, open: boolean): Spread[] {
  if (pages < 1) return []
  if (!open) return Array.from({ length: pages }, (_, at) => ({ left: null, right: at + 1 }))
  const spreads: Spread[] = [{ left: null, right: 1 }]
  for (let page = 2; page <= pages; page += 2) spreads.push({ left: page, right: page + 1 <= pages ? page + 1 : null })
  return spreads
}

/** Index of the spread that shows a page. */
export const spreadOf = (spreads: Spread[], page: number) => {
  const at = spreads.findIndex((spread) => spread.left === page || spread.right === page)
  return at < 0 ? 0 : at
}

/** The page the address should say for a spread: its first one. */
export const firstPage = (spread: Spread) => spread.left ?? spread.right ?? 1

/** The spread a step away, or null at the ends of the book. */
export const neighbour = (spreads: Spread[], index: number, direction: Direction) => {
  const next = index + direction
  return next >= 0 && next < spreads.length ? next : null
}

/** «Páginas 4 y 5 de 62» as the screen reader and the toolbar say it. */
export function describeSpread(spread: Spread, pages: number): string {
  const shown = [spread.left, spread.right].filter((page): page is number => page !== null)
  if (shown.length === 2) return `Páginas ${shown[0]} y ${shown[1]} de ${pages}`
  return `Página ${shown[0] ?? 1} de ${pages}`
}
