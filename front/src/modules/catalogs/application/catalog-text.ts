import type { CatalogText, SearchIndex } from "../domain/text"

/** Where the text of the catalogs comes from: the lines of each page, and the plain text to search in. */
export interface CatalogTextSource {
  text(slug: string): Promise<CatalogText | null>
  search(slug: string): Promise<SearchIndex | null>
}
