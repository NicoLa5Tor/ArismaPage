import type { CatalogSource } from "../application/catalog-source"
import { type Catalog, type Sheet, pageSrc } from "../domain/catalog"

// Server side only: the store's pages read the catalogs straight from the backend.
const base = () => process.env.ARISMA_ADMIN_API_URL || "http://127.0.0.1:9001"

type Wire = {
  slug: string; title: string; short: string; summary: string; ratio: number
  hasPdf: boolean; hasCover: boolean; pdfBytes: number | null; v: number; sheets: Sheet[]
}

function catalog(wire: Wire): Catalog {
  const pdfUrl = wire.hasPdf ? `/api/catalogos/${wire.slug}/pdf?v=${wire.v}` : null
  const coverUrl = wire.hasCover ? `/api/catalogos/${wire.slug}/cover?v=${wire.v}` : pageSrc(wire, 1)
  return { slug: wire.slug, title: wire.title, short: wire.short, summary: wire.summary, pages: wire.sheets.length, ratio: wire.ratio, pdfBytes: wire.pdfBytes ?? 0, pdfUrl, coverUrl, sheets: wire.sheets }
}

async function get<T>(path: string): Promise<T | null> {
  try {
    // no cache: a PDF uploaded in the panel shows on the next visit
    const response = await fetch(new URL(`/api/public/catalogs${path}`, base()), { cache: "no-store" })
    return response.ok ? ((await response.json()) as T) : null
  } catch {
    return null // without the backend the section shows no catalogs instead of breaking
  }
}

/** The store's catalogs that already have pages, as the backend keeps them. */
export const httpCatalogs: CatalogSource = {
  async list() { return ((await get<Wire[]>("")) ?? []).map(catalog) },
  async find(slug) {
    if (!/^[a-z0-9-]+$/.test(slug)) return null
    const wire = await get<Wire>(`/${slug}`)
    return wire ? catalog(wire) : null
  },
}
