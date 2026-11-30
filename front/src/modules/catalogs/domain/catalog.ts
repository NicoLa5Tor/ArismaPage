/** One page of a catalog: an image made from the PDF uploaded in the panel. */
export type Sheet = { id: string; v: number }

/** One PDF catalog of the store, shown as its pages one under another. */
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
  /** Where the PDF is downloaded. */
  pdfUrl: string | null
  /** The image shown as the book's cover on the shelf; the first page when there is none. */
  coverUrl: string
  /** The pages in reading order. */
  sheets: Sheet[]
}

export type PageSize = "read" | "thumb"

const FILE: Record<PageSize, string> = { read: "p", thumb: "t" }

/** Address of the image of a page (1 based) of a catalog in the given size. */
export function pageSrc(catalog: { sheets: Sheet[] }, page: number, size: PageSize = "read") {
  const sheet = catalog.sheets[page - 1]
  return sheet ? `/api/catalogos/pages/${sheet.id}/${FILE[size]}?v=${sheet.v}` : ""
}

export const catalogHref = (slug: string, page?: number) => (page && page > 1 ? `/catalogos/${slug}?p=${page}` : `/catalogos/${slug}`)

/** Page number from the address (`?p=12`), kept inside the catalog; the first page when it is missing or wrong. */
export function parsePage(value: string | string[] | undefined, pages: number): number {
  const raw = Array.isArray(value) ? value[0] : value
  const page = Number.parseInt(raw ?? "", 10)
  return Number.isFinite(page) ? Math.min(Math.max(page, 1), pages) : 1
}

export const megabytes = (bytes: number) => `${Math.round(bytes / 1e6)} MB`
