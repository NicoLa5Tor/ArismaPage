/** Where the Arisma Didácticos logo goes on a page: a box in shares of the page width (x, w) and height (y, h). */
export type LogoSlot = { x: number; y: number; w: number; h: number }

/** One PDF catalog of the store, already rendered to page images (see scripts/build-catalogs.py). */
export type Catalog = {
  slug: string
  title: string
  /** One or two words, for the big title behind the shelf. */
  short: string
  /** One line that says what the buyer finds inside. */
  summary: string
  pages: number
  /** Page height divided by page width. */
  ratio: number
  pdfBytes: number
  /** Where the original PDF can be saved; null when it is not offered. */
  pdfUrl: string | null
  /** Pages that get the logo in their red side band, by page number (see scripts/catalog-logo-slots.py). */
  logos?: Record<string, LogoSlot>
}

/** `bg` is the page without its text, to be shown under the text as HTML. */
export type PageSize = "read" | "bg" | "thumb"

const PREFIX: Record<PageSize, string> = { read: "p", bg: "b", thumb: "t" }

/** Address of the image of a page (1 based) of a catalog in the given size. */
export const pageSrc = (catalog: Pick<Catalog, "slug">, page: number, size: PageSize = "read") =>
  `/catalogos/${catalog.slug}/${PREFIX[size]}-${String(page).padStart(3, "0")}.webp`

export const catalogHref = (slug: string, page?: number) => (page && page > 1 ? `/catalogos/${slug}?p=${page}` : `/catalogos/${slug}`)

/** Page number from the address (`?p=12`), kept inside the catalog; the first page when it is missing or wrong. */
export function parsePage(value: string | string[] | undefined, pages: number): number {
  const raw = Array.isArray(value) ? value[0] : value
  const page = Number.parseInt(raw ?? "", 10)
  return Number.isFinite(page) ? Math.min(Math.max(page, 1), pages) : 1
}

export const megabytes = (bytes: number) => `${Math.round(bytes / 1e6)} MB`
