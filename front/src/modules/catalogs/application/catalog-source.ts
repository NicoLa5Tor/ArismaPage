import type { Catalog } from "../domain/catalog"

/** Where the store's catalogs come from. */
export interface CatalogSource {
  list(): Promise<Catalog[]>
  find(slug: string): Promise<Catalog | null>
}
