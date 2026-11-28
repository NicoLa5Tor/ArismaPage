import type { CatalogTextSource } from "../application/catalog-text"
import type { CatalogText, SearchIndex } from "../domain/text"

const cache = new Map<string, Promise<unknown>>()

/** Each file is fetched once; a missing or broken one answers null, so a catalog without text still opens. */
function load<T>(url: string): Promise<T | null> {
  let found = cache.get(url) as Promise<T | null> | undefined
  if (!found) {
    found = fetch(url).then((response) => (response.ok ? (response.json() as Promise<T>) : null)).catch(() => null)
    cache.set(url, found)
  }
  return found
}

/** Reads the JSON files that scripts/build-catalogs.py wrote next to the page images. */
export const httpCatalogText: CatalogTextSource = {
  text: (slug) => load<CatalogText>(`/catalogos/${slug}/text.json`),
  search: (slug) => load<SearchIndex>(`/catalogos/${slug}/search.json`),
}
